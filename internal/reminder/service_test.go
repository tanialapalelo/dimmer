package reminder_test

import (
	"context"
	"errors"
	"slices"
	"strings"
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
	// lost holds endpoints that receive the message but whose reply never arrives.
	lost map[string]bool
}

func (r *recorder) Send(_ context.Context, sub push.Subscription, m push.Message) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if err := r.fail[sub.Endpoint]; err != nil {
		return err
	}
	r.sent = append(r.sent, sent{sub.Endpoint, m})
	if r.lost[sub.Endpoint] {
		return errors.New("timeout")
	}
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
	w := &world{t: t, pool: testdb.New(t), now: time.Date(2027, 1, 5, 12, 30, 0, 0, time.UTC), push: &recorder{fail: map[string]error{}, lost: map[string]bool{}}}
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
	a := account.New(w.pool, 500, func() time.Time { return w.now })
	session, _, err := a.Join(ctx, endpoint, tz, "en")
	w.must(err)
	u, err := a.User(ctx, session)
	w.must(err)
	_, err = w.pool.Exec(ctx, "INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth) VALUES ($1, $2, '', '')", endpoint, u.ID)
	w.must(err)
	g, err := w.goals.Create(ctx, u.ID, goals.Input{Title: "Get the job", Why: "Because", StepLow: "Reread one", StepMedium: "Solve one", StepFull: "Solve two", PerWeek: 7})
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

func TestALaterTimeTodayRemindsAgain(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	u, _ := w.person("Asia/Jakarta", "phone")
	w.tick()
	old := w.push.sent[0].message.ReminderID
	accounts := account.New(w.pool, 500, func() time.Time { return w.now })
	at := func(clock string) { t.Helper(); w.must(accounts.SetPreferences(ctx, u, clock, nil)) }
	sent := func(want int) {
		t.Helper()
		w.tick()
		w.tick()
		if len(w.push.sent) != want {
			t.Fatalf("sent %d, want %d", len(w.push.sent), want)
		}
	}
	w.now = w.now.Add(time.Minute) // 19:31
	at("19:30")                    // the same time
	sent(1)
	at("19:00") // over for today, though it is less than an hour ago
	sent(1)
	at("19:33")
	sent(1)
	w.now = w.now.Add(2 * time.Minute)
	sent(2)
	// The buttons of both still work, and a step that is done is not asked for again.
	if _, err := w.svc.Answer(ctx, u, "en", old, "done"); err != nil {
		t.Fatal(err)
	}
	at("19:40")
	w.now = w.now.Add(7 * time.Minute)
	sent(2)
}

func TestDeletingAGoalNeverRemindsTwice(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	u, g := w.person("Asia/Jakarta", "phone")
	in := goals.Input{Title: "Second", Why: "x", StepLow: "x", StepMedium: "x", StepFull: "x", PerWeek: 1}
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
	next, err := w.svc.Answer(ctx, u, "en", id, "done")
	if err != nil || next != nil {
		t.Fatalf("next %v, err %v", next, err)
	}
	var level, date string
	w.must(w.pool.QueryRow(ctx, "SELECT level, local_date::text FROM done_steps WHERE goal_id = $1", g).Scan(&level, &date))
	if level != "medium" || date != "2027-01-05" {
		t.Fatalf("saved %s on %s", level, date)
	}
	if _, err := w.svc.Answer(ctx, u, "en", id, "done"); err != nil {
		t.Fatalf("tapping twice: %v", err)
	}
}

func TestLowThenDoneSavesLow(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	u, g := w.person("Asia/Jakarta", "phone")
	w.tick()
	id := w.push.sent[0].message.ReminderID
	next, err := w.svc.Answer(ctx, u, "en", id, "low")
	if err != nil || next == nil || next.Title != "Reread one" || next.ReminderID != id || !slices.Equal(next.Actions, []string{"done", "later"}) {
		t.Fatalf("next %+v, err %v", next, err)
	}
	_, err = w.svc.Answer(ctx, u, "en", id, "done")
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
	if m.Title != "Reread one" || !slices.Equal(m.Actions, []string{"done", "later"}) {
		t.Fatalf("after three silent: %+v, want the low step", m)
	}
	if m := w.nextDay(); m.Title != "Reread one" {
		t.Fatalf("still silent: %q, want the low step", m.Title)
	}
	// Done inside the app counts as well, not only from the notification.
	w.must(w.goals.MarkDone(ctx, u, g, "", "low", ""))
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
		if _, err := w.svc.Answer(ctx, c[0], "en", c[1], "done"); !errors.Is(err, reminder.ErrNotFound) {
			t.Errorf("got %v, want ErrNotFound", err)
		}
	}
	if _, err := w.svc.Answer(ctx, u, "en", id, "maybe"); !errors.Is(err, reminder.ErrAnswer) {
		t.Errorf("got %v, want ErrAnswer", err)
	}
}

func TestCrashBeforeSendingIsRetried(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	u, g := w.person("Asia/Jakarta", "phone")
	// What a server leaves behind when it dies between claiming the day and sending.
	var id string
	w.must(w.pool.QueryRow(ctx, `INSERT INTO reminders (user_id, goal_id, local_date, level, sent_at, attempts, leased_until)
		VALUES ($1, $2, '2027-01-05', 'medium', $3, 1, $4) RETURNING id`, u, g, w.now, w.now.Add(2*time.Minute)).Scan(&id))
	w.tick()
	if len(w.push.sent) != 0 {
		t.Fatal("sent while another server may still be sending")
	}
	w.now = w.now.Add(3 * time.Minute)
	w.tick()
	if len(w.push.sent) != 1 || w.push.sent[0].message.ReminderID != id {
		t.Fatalf("sent %+v, want reminder %s", w.push.sent, id)
	}
}

func TestLostReplyKeepsTheSameReminder(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	u, _ := w.person("Asia/Jakarta", "phone")
	w.push.lost["phone"] = true
	for range 60 {
		_ = w.svc.Tick(ctx)
		w.now = w.now.Add(time.Minute)
	}
	if n := len(w.push.sent); n < 2 || n > 2*reminder.MaxAttempts {
		t.Fatalf("sent %d times", n)
	}
	first := w.push.sent[0].message.ReminderID
	for _, s := range w.push.sent {
		if s.message.ReminderID != first {
			t.Fatal("a retry used a new reminder")
		}
	}
	if _, err := w.svc.Answer(ctx, u, "en", first, "done"); err != nil {
		t.Fatalf("answering the first one: %v", err)
	}
}

func TestUndeliveredRemindersAreNotSilentOnes(t *testing.T) {
	w := newWorld(t)
	w.person("Asia/Jakarta", "phone")
	w.push.fail["phone"] = errors.New("service is down")
	for range 3 {
		_ = w.svc.Tick(context.Background())
		w.now = w.now.Add(24 * time.Hour)
	}
	delete(w.push.fail, "phone")
	w.tick()
	if len(w.push.sent) != 1 || w.push.sent[0].message.Title != "Solve one" {
		t.Fatalf("sent %+v, want the medium step", w.push.sent)
	}
}

type flaky struct {
	*recorder
	failures int
}

func (f *flaky) Send(ctx context.Context, sub push.Subscription, m push.Message) error {
	if sub.Endpoint == "phone" && f.failures > 0 {
		f.failures--
		return errors.New("hiccup")
	}
	return f.recorder.Send(ctx, sub, m)
}

func TestOneHiccupStillReachesEveryBrowser(t *testing.T) {
	w := newWorld(t)
	u, _ := w.person("Asia/Jakarta", "phone")
	_, err := w.pool.Exec(context.Background(), "INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth) VALUES ('laptop', $1, '', '')", u)
	w.must(err)
	svc := reminder.New(w.pool, w.goals, &flaky{w.push, 1}, func() time.Time { return w.now })
	w.must(svc.Tick(context.Background()))
	if len(w.push.sent) != 2 {
		t.Fatalf("sent %+v, want phone and laptop", w.push.sent)
	}
}

func TestLaterMovesTheStepToAnotherDay(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	u, g := w.person("Asia/Jakarta", "phone")
	in := goals.Input{Title: "Get the job", StepLow: "Reread one", StepMedium: "Solve one", StepFull: "Solve two", PerWeek: 1}
	_, err := w.goals.Update(ctx, u, g, in) // its one day was Monday, so it moved to today
	w.must(err)
	w.tick()
	id := w.push.sent[0].message.ReminderID
	if _, err := w.svc.Answer(ctx, u, "en", id, "later"); err != nil {
		t.Fatal(err)
	}
	list, err := w.goals.List(ctx, u)
	w.must(err)
	if len(list[0].Week) != 1 || list[0].Week[0].Date <= "2027-01-05" || list[0].Week[0].Done {
		t.Fatalf("week %+v, want one step after the 5th", list[0].Week)
	}
	w.tick()
	if len(w.push.sent) != 1 {
		t.Fatalf("sent %d, want 1", len(w.push.sent))
	}
}

func TestDoneFinishesTheOfferedPiece(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	u, g := w.person("Asia/Jakarta", "phone")
	_, err := w.goals.Update(ctx, u, g, goals.Input{Kind: goals.Project, Title: "Run", PerWeek: 3})
	w.must(err)
	w.must(w.goals.SetPieces(ctx, u, g, []goals.PieceInput{{Title: "First"}, {Title: "Second"}}))
	w.tick()
	m := w.push.sent[0].message
	if m.Title != "First" {
		t.Fatalf("offered %q, want the first piece", m.Title)
	}
	for range 2 {
		_, err := w.svc.Answer(ctx, u, "en", m.ReminderID, "done")
		w.must(err)
	}
	list, err := w.goals.List(ctx, u)
	w.must(err)
	if p := list[0].Pieces; !p[0].Done || p[1].Done {
		t.Fatalf("pieces %+v, want only the first one done", p)
	}
}

func TestSundayInvitesToLookBack(t *testing.T) {
	w := newWorld(t)
	w.person("Asia/Jakarta", "phone")
	for range 5 {
		m := w.nextDay()
		if sunday := w.now.Weekday() == time.Sunday; strings.Contains(m.Body, "look back") != sunday {
			t.Fatalf("%s: %q", w.now.Weekday(), m.Body)
		}
	}
}

func TestSundayWithoutAStepIsARecap(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	u, g := w.person("Asia/Jakarta", "phone")
	_, err := w.pool.Exec(ctx, "UPDATE users SET language = 'id' WHERE id = $1", u)
	w.must(err)
	w.must(w.goals.MarkDone(ctx, u, g, "", "low", "")) // Tuesday
	w.now = w.now.Add(5 * 24 * time.Hour)              // Sunday, before the reminder is sent
	w.must(w.goals.MarkDone(ctx, u, g, "", "low", ""))
	w.tick()
	w.now = w.now.Add(time.Minute)
	w.tick()
	if len(w.push.sent) != 1 {
		t.Fatalf("sent %d, want one recap", len(w.push.sent))
	}
	if m := w.push.sent[0].message; m.Title != "Minggumu: 2 langkah" || m.Open != "review" || len(m.Actions) != 0 || m.Language != "id" {
		t.Fatalf("recap %+v", m)
	}
}

func TestAReminderNearMidnightIsTriedAgain(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	u, g := w.person("UTC", "phone")
	_, err := w.pool.Exec(ctx, "UPDATE users SET remind_at = '23:59' WHERE id = $1", u)
	w.must(err)
	w.now = time.Date(2027, 1, 5, 23, 59, 0, 0, time.UTC)
	w.push.fail["phone"] = errors.New("service is down")
	if w.svc.Tick(ctx) == nil {
		t.Fatal("want the failure")
	}
	delete(w.push.fail, "phone")
	w.now = w.now.Add(5 * time.Minute)
	w.tick()
	if len(w.push.sent) != 1 {
		t.Fatalf("sent %d, want 1", len(w.push.sent))
	}
	_, err = w.svc.Answer(ctx, u, "en", w.push.sent[0].message.ReminderID, "done")
	w.must(err)
	var date string
	w.must(w.pool.QueryRow(ctx, "SELECT local_date::text FROM done_steps WHERE goal_id = $1", g).Scan(&date))
	if date != "2027-01-05" {
		t.Fatalf("saved on %s, want the day of the reminder", date)
	}
}

func TestDoneGoesOnWithTheNextGoal(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	u, _ := w.person("Asia/Jakarta", "phone")
	_, err := w.goals.Create(ctx, u, goals.Input{Title: "Read", StepLow: "One page", StepMedium: "Ten pages", StepFull: "A chapter", PerWeek: 7})
	w.must(err)
	w.tick()
	m := w.push.sent[0].message
	if m.Body != "Get the job. Also today: Read." {
		t.Fatalf("body %q", m.Body)
	}
	next, err := w.svc.Answer(ctx, u, "en", m.ReminderID, "done")
	w.must(err)
	if next == nil || next.Title != "Ten pages" || next.Body != "Read" || next.ReminderID == m.ReminderID {
		t.Fatalf("next %+v", next)
	}
	again, err := w.svc.Answer(ctx, u, "en", m.ReminderID, "done") // the answer was lost on its way
	w.must(err)
	if again == nil || again.ReminderID != next.ReminderID {
		t.Fatalf("again %+v, want the same step", again)
	}
	list, err := w.goals.List(ctx, u)
	w.must(err)
	if !list[0].DoneToday || list[1].DoneToday {
		t.Fatal("tapping twice finished the next goal")
	}
	last, err := w.svc.Answer(ctx, u, "en", next.ReminderID, "done")
	w.must(err)
	if last != nil {
		t.Fatalf("after everything is done: %+v", last)
	}
	if again, err = w.svc.Answer(ctx, u, "en", m.ReminderID, "done"); err != nil || again != nil {
		t.Fatalf("an old tap: %+v, %v", again, err)
	}
	w.now = w.now.Add(time.Minute)
	w.tick()
	if len(w.push.sent) != 1 {
		t.Fatalf("sent %d, want 1", len(w.push.sent))
	}
	_, err = w.pool.Exec(ctx, "DELETE FROM done_steps")
	w.must(err)
	w.now = w.now.Add(12 * time.Hour)
	if next, err := w.svc.Answer(ctx, u, "en", m.ReminderID, "done"); err != nil || next != nil {
		t.Fatalf("the next morning: %+v, %v", next, err)
	}
}

func TestNextGoalKeepsTheEnergy(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	u, _ := w.person("Asia/Jakarta", "phone")
	_, err := w.goals.Create(ctx, u, goals.Input{Title: "Read", StepLow: "One page", StepMedium: "Ten pages", StepFull: "A chapter", PerWeek: 7})
	w.must(err)
	w.tick()
	id := w.push.sent[0].message.ReminderID
	_, err = w.svc.Answer(ctx, u, "en", id, "low")
	w.must(err)
	next, err := w.svc.Answer(ctx, u, "en", id, "done")
	w.must(err)
	if next == nil || next.Title != "One page" || !slices.Equal(next.Actions, []string{"done", "later"}) {
		t.Fatalf("next %+v, want the low step", next)
	}
}

func TestTheSecondGoalIsRemindedWhenTheFirstIsDone(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	u, first := w.person("Asia/Jakarta", "phone")
	_, err := w.goals.Create(ctx, u, goals.Input{Title: "Read", StepLow: "One page", StepMedium: "Ten pages", StepFull: "A chapter", PerWeek: 7})
	w.must(err)
	w.must(w.goals.MarkDone(ctx, u, first, "", "medium", ""))
	w.tick()
	if len(w.push.sent) != 1 || w.push.sent[0].message.Title != "Ten pages" {
		t.Fatalf("sent %+v", w.push.sent)
	}
}

func TestNoRemindersDuringABreak(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	u, _ := w.person("Asia/Jakarta", "phone")
	w.must(w.goals.StartBreak(ctx, u, "2027-01-10")) // until Sunday, which has no recap either
	for range 6 {
		w.tick()
		w.now = w.now.Add(24 * time.Hour)
	}
	if len(w.push.sent) != 0 {
		t.Fatalf("sent %+v", w.push.sent)
	}
	w.tick()
	if len(w.push.sent) != 1 {
		t.Fatalf("sent %d after the break, want 1", len(w.push.sent))
	}
}

func TestTheSameTapAlwaysOffersTheSameStep(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	u, _ := w.person("UTC", "phone")
	_, err := w.goals.Create(ctx, u, goals.Input{Title: "Read", StepLow: "One page", StepMedium: "Ten pages", StepFull: "A chapter", PerWeek: 7})
	w.must(err)
	w.now = time.Date(2027, 1, 5, 19, 30, 0, 0, time.UTC)
	for day := range 3 { // the second goal is never answered
		m := w.nextDay()
		first, err := w.svc.Answer(ctx, u, "en", m.ReminderID, "done")
		w.must(err)
		again, err := w.svc.Answer(ctx, u, "en", m.ReminderID, "done")
		w.must(err)
		if first == nil || again == nil || first.Title != again.Title || first.ReminderID != again.ReminderID {
			t.Fatalf("day %d: %+v, then %+v", day, first, again)
		}
	}
}
