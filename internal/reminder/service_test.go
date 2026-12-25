package reminder_test

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/tanialapalelo/dimmer/internal/account"
	"github.com/tanialapalelo/dimmer/internal/goals"
	"github.com/tanialapalelo/dimmer/internal/push"
	"github.com/tanialapalelo/dimmer/internal/reminder"
	"github.com/tanialapalelo/dimmer/internal/testdb"
)

type sent struct {
	endpoint string
	message  push.Message
}

type recorder struct {
	mu   sync.Mutex
	sent []sent
	fail map[string]error
}

func (r *recorder) Send(_ context.Context, sub push.Subscription, m push.Message) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if err := r.fail[sub.Endpoint]; err != nil {
		return err
	}
	r.sent = append(r.sent, sent{sub.Endpoint, m})
	return nil
}

type world struct {
	t     *testing.T
	pool  *pgxpool.Pool
	now   time.Time
	push  *recorder
	goals *goals.Service
	svc   *reminder.Service
}

// Tuesday 5 January 2027, 19:30 in Jakarta.
func newWorld(t *testing.T) *world {
	w := &world{t: t, pool: testdb.New(t), now: time.Date(2027, 1, 5, 12, 30, 0, 0, time.UTC), push: &recorder{fail: map[string]error{}}}
	clock := func() time.Time { return w.now }
	w.goals = goals.New(w.pool, clock)
	w.svc = reminder.New(w.pool, w.goals, w.push, clock)
	return w
}

func (w *world) must(err error) {
	w.t.Helper()
	if err != nil {
		w.t.Fatal(err)
	}
}

// person joins, subscribes one phone and adds one goal that reminds daily at 19:30.
func (w *world) person(tz, endpoint string) (userID, goalID string) {
	w.t.Helper()
	ctx := context.Background()
	a := account.New(w.pool, "test-invite-code", func() time.Time { return w.now })
	session, _, err := a.Join(ctx, endpoint, "test-invite-code", tz)
	w.must(err)
	u, err := a.User(ctx, session)
	w.must(err)
	_, err = w.pool.Exec(ctx, "INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth) VALUES ($1, $2, '', '')", endpoint, u.ID)
	w.must(err)
	g, err := w.goals.Create(ctx, u.ID, goals.Input{Title: "Get the job", Why: "Because", StepLow: "Reread one", StepMedium: "Solve one", StepFull: "Solve two",
		Days: []int{1, 2, 3, 4, 5, 6, 7}, RemindAt: "19:30"})
	w.must(err)
	return u.ID, g.ID
}

func (w *world) tick() { w.t.Helper(); w.must(w.svc.Tick(context.Background())) }

// nextDay ticks at the same time on the next day and returns that day's message.
func (w *world) nextDay() push.Message {
	w.t.Helper()
	before := len(w.push.sent)
	w.now = w.now.Add(24 * time.Hour)
	w.tick()
	if len(w.push.sent) != before+1 {
		w.t.Fatalf("sent %d messages, want 1", len(w.push.sent)-before)
	}
	return w.push.sent[before].message
}

func TestTickTwiceSendsOnce(t *testing.T) {
	w := newWorld(t)
	w.person("Asia/Jakarta", "phone")
	other := reminder.New(w.pool, w.goals, w.push, func() time.Time { return w.now })
	var wg sync.WaitGroup
	for _, s := range []*reminder.Service{w.svc, other} {
		wg.Go(func() {
			if err := s.Tick(context.Background()); err != nil {
				t.Error(err)
			}
		})
	}
	wg.Wait()
	w.now = w.now.Add(time.Minute)
	w.tick()
	if len(w.push.sent) != 1 {
		t.Fatalf("sent %d, want 1", len(w.push.sent))
	}
	m := w.push.sent[0].message
	if m.Title != "Solve one" || m.Body != "Get the job" || m.ReminderID == "" || len(m.Actions) != 2 {
		t.Fatalf("message %+v", m)
	}
}

func TestTickUsesTheUsersTimezone(t *testing.T) {
	w := newWorld(t)
	w.person("Asia/Jakarta", "jakarta")
	w.person("UTC", "utc")
	w.tick()
	if len(w.push.sent) != 1 || w.push.sent[0].endpoint != "jakarta" {
		t.Fatalf("sent %+v, want only jakarta", w.push.sent)
	}
}

func TestTravelNeverRemindsTwiceOnOneDate(t *testing.T) {
	w := newWorld(t)
	u, _ := w.person("Asia/Jakarta", "phone")
	w.tick()
	_, err := w.pool.Exec(context.Background(), "UPDATE users SET timezone = 'UTC' WHERE id = $1", u)
	w.must(err)
	w.now = w.now.Add(7 * time.Hour) // 19:30 again, on the same date
	w.tick()
	if len(w.push.sent) != 1 {
		t.Fatalf("sent %d, want 1", len(w.push.sent))
	}
}

func TestDeletingAGoalNeverRemindsTwice(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	u, g := w.person("Asia/Jakarta", "phone")
	in := goals.Input{Title: "Second", Why: "x", StepLow: "x", StepMedium: "x", StepFull: "x", Days: []int{2}, RemindAt: "19:31"}
	_, err := w.goals.Create(ctx, u, in)
	w.must(err)
	w.tick()
	w.must(w.goals.Delete(ctx, u, g))
	w.now = w.now.Add(time.Minute)
	w.tick()
	if len(w.push.sent) != 1 {
		t.Fatalf("sent %d, want 1", len(w.push.sent))
	}
}

func TestGoneSubscriptionIsDeleted(t *testing.T) {
	w := newWorld(t)
	w.person("Asia/Jakarta", "phone")
	w.push.fail["phone"] = push.ErrGone
	w.tick()
	var left int
	w.must(w.pool.QueryRow(context.Background(), "SELECT count(*) FROM push_subscriptions").Scan(&left))
	if left != 0 {
		t.Fatal("the dead subscription is still there")
	}
}

func TestOneFailedPushDoesNotStopOthers(t *testing.T) {
	w := newWorld(t)
	w.person("Asia/Jakarta", "a-broken")
	w.person("Asia/Jakarta", "b-fine")
	w.push.fail["a-broken"] = errors.New("service is down")
	_ = w.svc.Tick(context.Background())
	if len(w.push.sent) != 1 || w.push.sent[0].endpoint != "b-fine" {
		t.Fatalf("sent %+v", w.push.sent)
	}
	delete(w.push.fail, "a-broken") // the next minute tries again
	w.now = w.now.Add(time.Minute)
	w.tick()
	if len(w.push.sent) != 2 || w.push.sent[1].endpoint != "a-broken" {
		t.Fatalf("not retried: %+v", w.push.sent)
	}
}

func TestAnswerDoneSavesTheStep(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	u, g := w.person("Asia/Jakarta", "phone")
	w.tick()
	id := w.push.sent[0].message.ReminderID
	w.now = w.now.Add(12 * time.Hour) // answered the next morning: still that day's step
	next, err := w.svc.Answer(ctx, u, id, "done")
	if err != nil || next != nil {
		t.Fatalf("next %v, err %v", next, err)
	}
	var level, date string
	w.must(w.pool.QueryRow(ctx, "SELECT level, local_date::text FROM done_steps WHERE goal_id = $1", g).Scan(&level, &date))
	if level != "medium" || date != "2027-01-05" {
		t.Fatalf("saved %s on %s", level, date)
	}
	if _, err := w.svc.Answer(ctx, u, id, "done"); err != nil {
		t.Fatalf("tapping twice: %v", err)
	}
}

func TestLowThenDoneSavesLow(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	u, g := w.person("Asia/Jakarta", "phone")
	w.tick()
	id := w.push.sent[0].message.ReminderID
	next, err := w.svc.Answer(ctx, u, id, "low")
	if err != nil || next == nil || next.Title != "Reread one" || next.ReminderID != id || len(next.Actions) != 1 || next.Actions[0] != "done" {
		t.Fatalf("next %+v, err %v", next, err)
	}
	_, err = w.svc.Answer(ctx, u, id, "done")
	w.must(err)
	var level string
	w.must(w.pool.QueryRow(ctx, "SELECT level FROM done_steps WHERE goal_id = $1", g).Scan(&level))
	if level != "low" {
		t.Fatalf("saved %s, want low", level)
	}
}

func TestDoneEndsTheLowPeriod(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	u, g := w.person("Asia/Jakarta", "phone")
	w.tick()
	w.nextDay()
	if m := w.nextDay(); m.Title != "Solve one" {
		t.Fatalf("third reminder: %q, want the medium step", m.Title)
	}
	m := w.nextDay()
	if m.Title != "Reread one" || len(m.Actions) != 1 {
		t.Fatalf("after three silent: %+v, want the low step with only Done", m)
	}
	if m := w.nextDay(); m.Title != "Reread one" {
		t.Fatalf("still silent: %q, want the low step", m.Title)
	}
	// Done inside the app counts as well, not only from the notification.
	w.must(w.goals.MarkDone(ctx, u, g, "low"))
	if m := w.nextDay(); m.Title != "Solve one" {
		t.Fatalf("after Done: %q, want the medium step", m.Title)
	}
}

func TestCannotAnswerAnotherUsersReminder(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	u, _ := w.person("Asia/Jakarta", "phone")
	stranger, _ := w.person("UTC", "other")
	w.tick()
	id := w.push.sent[0].message.ReminderID
	for _, c := range [][2]string{{stranger, id}, {u, "nope"}} {
		if _, err := w.svc.Answer(ctx, c[0], c[1], "done"); !errors.Is(err, reminder.ErrNotFound) {
			t.Errorf("got %v, want ErrNotFound", err)
		}
	}
	if _, err := w.svc.Answer(ctx, u, id, "maybe"); !errors.Is(err, reminder.ErrAnswer) {
		t.Errorf("got %v, want ErrAnswer", err)
	}
}
