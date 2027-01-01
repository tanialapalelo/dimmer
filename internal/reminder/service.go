package reminder

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/tanialapalelo/dimmer/internal/goals"
	"github.com/tanialapalelo/dimmer/internal/push"
)

// Errors a handler turns into an answer.
var (
	ErrNotFound = errors.New("reminder: not found")
	ErrAnswer   = errors.New("reminder: the answer must be done, low or later")
)

// MaxAttempts is how often one day's reminder is tried before giving up.
const MaxAttempts = 6

// lease is longer than one attempt can take, so a claim left by a server that
// died is picked up only after that server has surely stopped sending.
const lease = 2 * time.Minute

// Sender delivers one message to one browser.
type Sender interface {
	Send(ctx context.Context, sub push.Subscription, m push.Message) error
}

// Service sends the daily reminder and records answers.
type Service struct {
	pool  *pgxpool.Pool
	goals *goals.Service
	subs  *push.Store
	send  Sender
	now   func() time.Time
}

// New returns a Service.
func New(pool *pgxpool.Pool, g *goals.Service, send Sender, now func() time.Time) *Service {
	return &Service{pool: pool, goals: g, subs: push.NewStore(pool), send: send, now: now}
}

type person struct {
	ID, Timezone, RemindAt, Language string
}

// atOnce is how many people are reminded at the same time, so one slow push
// service doesn't hold up everyone behind it.
const atOnce = 6

// Tick sends every reminder that is due. Call it once a minute. One person's
// problem never keeps the others from being reminded.
func (s *Service) Tick(ctx context.Context) error {
	rows, err := s.pool.Query(ctx, `SELECT u.id, u.timezone, u.remind_at, u.language FROM users u
		WHERE EXISTS (SELECT 1 FROM push_subscriptions p WHERE p.user_id = u.id) ORDER BY u.id`)
	if err != nil {
		return fmt.Errorf("reminder: list people: %w", err)
	}
	people, err := pgx.CollectRows(rows, pgx.RowToStructByPos[person])
	if err != nil {
		return fmt.Errorf("reminder: list people: %w", err)
	}
	var problems []error
	var mu sync.Mutex
	report := func(err error) {
		if err != nil {
			mu.Lock()
			defer mu.Unlock()
			problems = append(problems, err)
		}
	}
	var wg sync.WaitGroup
	places := make(chan struct{}, atOnce)
	for _, p := range people {
		loc, err := time.LoadLocation(p.Timezone)
		if err != nil {
			report(fmt.Errorf("reminder: time zone: %w", err))
			continue
		}
		day, ok := Slot(s.now().In(loc), p.RemindAt)
		if !ok {
			continue
		}
		places <- struct{}{}
		wg.Go(func() {
			defer func() { <-places }()
			report(s.remind(ctx, p, day))
		})
	}
	wg.Wait()
	return errors.Join(problems...)
}

func (s *Service) remind(ctx context.Context, p person, date time.Time) error {
	var sent bool
	if err := s.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM reminders
		WHERE user_id = $1 AND local_date = $2 AND follows IS NULL AND NOT replaced AND delivered_at IS NOT NULL)`, p.ID, date).Scan(&sent); err != nil {
		return fmt.Errorf("reminder: check today: %w", err)
	}
	if sent {
		return nil
	}
	if off, err := s.goals.IsOff(ctx, p.ID, date); err != nil || off {
		return err
	}
	list, err := s.goals.ListOn(ctx, p.ID, date)
	if err != nil {
		return err
	}
	sunday := date.Weekday() == time.Sunday
	due := Due(list, date)
	if len(due) == 0 {
		// A Sunday without a step still looks back on the week.
		if !sunday || len(list) == 0 {
			return nil
		}
		return s.deliver(ctx, p, date, nil, "low", nil, func(id string) push.Message { return recap(id, list, p.Language) })
	}
	g := due[0]
	answered, err := s.lastAnswered(ctx, g.ID, date)
	if err != nil {
		return err
	}
	level := Level(answered)
	return s.deliver(ctx, p, date, &g.ID, level, pieceOf(g), func(id string) push.Message {
		m := message(id, g, level, due[1:], p.Language)
		if sunday {
			m.Body += " " + say(p.Language, "Your week is ready to look back on in Dimmer.")
		}
		return m
	})
}

// pieceOf is the step of a goal that a message is about, if it has steps.
func pieceOf(g goals.Goal) *string {
	if g.Next == nil {
		return nil
	}
	return &g.Next.ID
}

// deliver claims the day, sends the message and records how that went. goalID
// is nil for a message that is about no single goal.
func (s *Service) deliver(ctx context.Context, p person, date time.Time, goalID *string, level string, piece *string, write func(id string) push.Message) error {
	// Claim the day before sending. The row is leased, so two servers never
	// send at once, and it stays the same row in every attempt, so a tap on
	// any copy finds its reminder.
	var id string
	var attempt int
	err := s.pool.QueryRow(ctx, `INSERT INTO reminders AS r (user_id, goal_id, local_date, level, sent_at, leased_until, piece_id)
		VALUES ($1, $2, $3, $4, $5, $6, $8::text::uuid)
		ON CONFLICT (user_id, local_date) WHERE follows IS NULL AND NOT replaced DO UPDATE
			SET level = EXCLUDED.level, piece_id = EXCLUDED.piece_id, sent_at = EXCLUDED.sent_at, leased_until = EXCLUDED.leased_until, attempts = r.attempts + 1
			WHERE r.goal_id IS NOT DISTINCT FROM EXCLUDED.goal_id AND r.delivered_at IS NULL AND r.answer IS NULL
				AND r.attempts < $7 AND r.leased_until <= $5
		RETURNING id, attempts`, p.ID, goalID, date, level, s.now(), s.now().Add(lease), MaxAttempts, piece).Scan(&id, &attempt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("reminder: claim the day: %w", err)
	}

	delivered, sendErr := s.sendAll(ctx, p.ID, write(id))
	// Record the result even while the server is shutting down.
	ctx = context.WithoutCancel(ctx)
	if delivered > 0 {
		_, err = s.pool.Exec(ctx, "UPDATE reminders SET delivered_at = $2 WHERE id = $1", id, s.now())
	} else {
		wait := time.Minute << (attempt - 1) // 1, 2, 4, 8, 16 minutes
		_, err = s.pool.Exec(ctx, "UPDATE reminders SET leased_until = $2 WHERE id = $1", id, s.now().Add(wait))
	}
	if err != nil {
		return errors.Join(sendErr, fmt.Errorf("reminder: record the result: %w", err))
	}
	return sendErr
}

// sendAll sends to all of the user's browsers at once and tells how many
// accepted the message.
func (s *Service) sendAll(ctx context.Context, userID string, m push.Message) (delivered int, err error) {
	subs, err := s.subs.For(ctx, userID)
	if err != nil {
		return 0, err
	}
	results := make([]error, len(subs))
	var wg sync.WaitGroup
	for i, sub := range subs {
		wg.Go(func() { results[i] = s.sendOne(ctx, sub, m) })
	}
	wg.Wait()
	var problems []error
	for _, err := range results {
		switch {
		case err == nil:
			delivered++
		case !errors.Is(err, push.ErrGone):
			problems = append(problems, err)
		}
	}
	return delivered, errors.Join(problems...)
}

// sendOne tries twice, because once one browser has the reminder, the others
// get no later attempt.
func (s *Service) sendOne(ctx context.Context, sub push.Subscription, m push.Message) error {
	err := s.send.Send(ctx, sub, m)
	if err != nil && !errors.Is(err, push.ErrGone) && ctx.Err() == nil {
		err = s.send.Send(ctx, sub, m)
	}
	if errors.Is(err, push.ErrGone) {
		if problem := s.subs.Delete(ctx, sub.Endpoint); problem != nil {
			return problem
		}
	}
	return err
}

// SendTest sends one message to every browser of the user, for checking that
// notifications arrive. It reports how many push services accepted it.
func (s *Service) SendTest(ctx context.Context, userID, language string) (int, error) {
	return s.sendAll(ctx, userID, push.Message{ReminderID: TestID, Title: say(language, "This is a test"), Body: say(language, "If there are buttons below, try one."), Actions: []string{"done", "low"}, Language: language})
}

// TestID marks the test message, whose answers are not saved.
const TestID = "test"

// lastAnswered tells, for the goal's last three reminders before that day, whether each was
// answered: with a button, or by finishing a step on that day or later. A
// reminder that never arrived says nothing about the person, so it is left out.
func (s *Service) lastAnswered(ctx context.Context, goalID string, before time.Time) ([]bool, error) {
	rows, err := s.pool.Query(ctx, `SELECT r.answer IS NOT NULL OR EXISTS
			(SELECT 1 FROM done_steps d WHERE d.goal_id = r.goal_id AND d.local_date >= r.local_date)
		FROM reminders r WHERE r.goal_id = $1 AND r.local_date < $3 AND NOT r.replaced AND (r.delivered_at IS NOT NULL OR r.answer IS NOT NULL) ORDER BY r.local_date DESC LIMIT $2`, goalID, silentLimit, before)
	if err != nil {
		return nil, fmt.Errorf("reminder: read answers: %w", err)
	}
	answered, err := pgx.CollectRows(rows, pgx.RowTo[bool])
	if err != nil {
		return nil, fmt.Errorf("reminder: read answers: %w", err)
	}
	return answered, nil
}

// Answer records a tap. "done" saves the step on the reminder's own date, and
// returns the next goal's step while there is one left that day.
// "low" switches to the low step and returns the message to show instead.
// "later" moves the step to another day of the week.
func (s *Service) Answer(ctx context.Context, userID, language, reminderID, answer string) (*push.Message, error) {
	if answer != "done" && answer != "low" && answer != "later" {
		return nil, ErrAnswer
	}
	if reminderID == TestID {
		if answer == "low" {
			return &push.Message{ReminderID: TestID, Title: say(language, "Low energy works"), Body: say(language, "Now try Done."), Actions: []string{"done"}, Language: language}, nil
		}
		return &push.Message{ReminderID: TestID, Title: say(language, "Done works"), Body: say(language, "You're all set."), Actions: []string{}, Language: language}, nil
	}
	today, err := s.goals.Today(ctx, userID)
	if err != nil {
		return nil, fmt.Errorf("reminder: answer: %w", err)
	}
	var next *push.Message
	var level string
	var date time.Time
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		var g goals.Goal
		var piece, step string
		if err := tx.QueryRow(ctx, `SELECT g.id, g.kind, g.title, g.step_low, r.level, r.local_date, COALESCE(r.piece_id::text, ''), COALESCE(p.title, '')
			FROM reminders r JOIN goals g ON g.id = r.goal_id LEFT JOIN pieces p ON p.id = r.piece_id
			WHERE r.user_id = $1 AND r.id = $2 FOR UPDATE OF r`, userID, reminderID).
			Scan(&g.ID, &g.Kind, &g.Title, &g.StepLow, &level, &date, &piece, &step); err != nil {
			return err
		}
		if piece != "" {
			g.Next = &goals.Piece{ID: piece, Title: step}
		}
		if answer == "low" {
			next = new(push.Message)
			*next = message(reminderID, g, "low", nil, language)
			_, err := tx.Exec(ctx, "UPDATE reminders SET answer = COALESCE(answer, 'low'), level = 'low' WHERE id = $1", reminderID)
			return err
		}
		if answer == "later" {
			tag, err := tx.Exec(ctx, "UPDATE reminders SET answer = 'later' WHERE id = $1 AND answer IS DISTINCT FROM 'done' AND answer IS DISTINCT FROM 'later'", reminderID)
			if err != nil || tag.RowsAffected() == 0 {
				return err // the same tap again must not move the next step too
			}
			return s.goals.PutOff(ctx, tx, g.ID, date, today)
		}
		if err := s.goals.Finish(ctx, tx, g.ID, date, level, piece); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, "UPDATE reminders SET answer = 'done' WHERE id = $1", reminderID)
		return err
	})
	if errors.Is(err, pgx.ErrNoRows) || goals.BadID(err) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("reminder: answer: %w", err)
	}
	if answer == "done" {
		// The step is saved by now. Without a next one the tap still did its work,
		// so a problem here must not look like a lost answer.
		next, _ = s.follow(ctx, userID, language, reminderID, date, level)
	}
	return next, nil
}

// follow goes on with the next goal of today, on the same energy. The same tap
// sent twice gets the same answer. It returns nil when nothing is left.
func (s *Service) follow(ctx context.Context, userID, language, reminderID string, date time.Time, level string) (*push.Message, error) {
	today, err := s.goals.Today(ctx, userID)
	if err != nil || !date.Equal(today) {
		return nil, err // yesterday's list is over
	}
	list, err := s.goals.ListOn(ctx, userID, date)
	if err != nil {
		return nil, err
	}
	due := Due(list, date)
	if len(due) == 0 {
		return nil, nil
	}
	g := due[0]
	if level != "low" {
		answered, err := s.lastAnswered(ctx, g.ID, date)
		if err != nil {
			return nil, err
		}
		level = Level(answered)
	}
	var id string
	err = s.pool.QueryRow(ctx, `INSERT INTO reminders AS r (user_id, goal_id, local_date, level, sent_at, leased_until, delivered_at, piece_id, follows)
		VALUES ($1, $2, $3, $4, $5, $5, $5, $6::text::uuid, $7)
		ON CONFLICT (follows) DO UPDATE SET sent_at = EXCLUDED.sent_at, level = EXCLUDED.level, piece_id = EXCLUDED.piece_id
			WHERE r.goal_id = EXCLUDED.goal_id AND r.answer IS NULL
		RETURNING id`, userID, g.ID, date, level, s.now(), pieceOf(g), reminderID).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil // it was followed and answered before
	}
	if err != nil {
		return nil, fmt.Errorf("reminder: follow: %w", err)
	}
	m := message(id, g, level, due[1:], language)
	return &m, nil
}

// message shows two buttons, because Android shows no more: Low energy comes
// first, and Not today once the step is already the small one. It names the
// goals that come after this one today.
func message(id string, g goals.Goal, level string, others []goals.Goal, language string) push.Message {
	m := push.Message{ReminderID: id, Title: g.Step(level, language), Body: g.Title, Actions: []string{"done", "low"}, Language: language}
	if level == "low" {
		m.Actions[1] = "later"
	}
	if g.Kind == goals.Number && !g.Ticks() { // how much it was can only be filled in in the app
		m.Actions = []string{"later"}
	}
	if len(others) > 0 {
		names := make([]string, len(others))
		for i, o := range others {
			names[i] = o.Title
		}
		m.Body += ". " + fmt.Sprintf(say(language, "Also today: %s."), strings.Join(names, ", "))
	}
	return m
}

// recap ends a week without asking for anything.
func recap(id string, list []goals.Goal, language string) push.Message {
	steps := 0
	for _, g := range list {
		for _, d := range g.Week {
			if d.Done {
				steps++
			}
		}
	}
	m := push.Message{ReminderID: id, Actions: []string{}, Language: language, Open: "review"}
	switch steps {
	case 0:
		m.Title, m.Body = say(language, "A quiet week is fine"), say(language, "A new one starts tomorrow.")
		return m
	case 1:
		m.Title = say(language, "Your week: 1 step")
	default:
		m.Title = fmt.Sprintf(say(language, "Your week: %d steps"), steps)
	}
	m.Body = say(language, "Look back: are you closer?")
	return m
}
