package reminder

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/tanialapalelo/dimmer/internal/goals"
	"github.com/tanialapalelo/dimmer/internal/push"
)

// Errors a handler turns into an answer.
var (
	ErrNotFound = errors.New("reminder: not found")
	ErrAnswer   = errors.New("reminder: the answer must be done or low")
)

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
	ID, Timezone string
}

// Tick sends every reminder that is due. Call it once a minute. One person's
// problem never keeps the others from being reminded.
func (s *Service) Tick(ctx context.Context) error {
	rows, err := s.pool.Query(ctx, `SELECT u.id, u.timezone FROM users u
		WHERE EXISTS (SELECT 1 FROM push_subscriptions p WHERE p.user_id = u.id) ORDER BY u.id`)
	if err != nil {
		return fmt.Errorf("reminder: list people: %w", err)
	}
	people, err := pgx.CollectRows(rows, pgx.RowToStructByPos[person])
	if err != nil {
		return fmt.Errorf("reminder: list people: %w", err)
	}
	var problems []error
	for _, p := range people {
		if err := s.remind(ctx, p); err != nil {
			problems = append(problems, err)
		}
	}
	return errors.Join(problems...)
}

func (s *Service) remind(ctx context.Context, p person) error {
	loc, err := time.LoadLocation(p.Timezone)
	if err != nil {
		return fmt.Errorf("reminder: time zone: %w", err)
	}
	now := s.now().In(loc)
	date := goals.LocalDate(now)

	var sentToday bool
	if err := s.pool.QueryRow(ctx, "SELECT EXISTS (SELECT 1 FROM reminders WHERE user_id = $1 AND local_date = $2)", p.ID, date).Scan(&sentToday); err != nil {
		return fmt.Errorf("reminder: check today: %w", err)
	}
	if sentToday {
		return nil
	}
	list, err := s.goals.List(ctx, p.ID)
	if err != nil {
		return err
	}
	g, ok := Due(list, now, sentToday)
	if !ok {
		return nil
	}
	answered, err := s.lastAnswered(ctx, g.ID)
	if err != nil {
		return err
	}
	level := Level(answered)

	// Claim the day before sending: whoever inserts the row sends, so two
	// servers or a quick restart never send twice.
	var id string
	err = s.pool.QueryRow(ctx, `INSERT INTO reminders (user_id, goal_id, local_date, level, sent_at) VALUES ($1, $2, $3, $4, $5)
		ON CONFLICT (user_id, local_date) DO NOTHING RETURNING id`, p.ID, g.ID, date, level, s.now()).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("reminder: claim the day: %w", err)
	}

	delivered, sendErr := s.sendAll(ctx, p.ID, message(id, g, level))
	if delivered == 0 {
		// Nobody saw it: release the day so the next minute tries again, and
		// so it never counts as an unanswered reminder.
		if _, err := s.pool.Exec(context.WithoutCancel(ctx), "DELETE FROM reminders WHERE id = $1", id); err != nil {
			return errors.Join(sendErr, fmt.Errorf("reminder: release the day: %w", err))
		}
	}
	return sendErr
}

func (s *Service) sendAll(ctx context.Context, userID string, m push.Message) (delivered int, err error) {
	subs, err := s.subs.For(ctx, userID)
	if err != nil {
		return 0, err
	}
	var problems []error
	for _, sub := range subs {
		switch err := s.send.Send(ctx, sub, m); {
		case err == nil:
			delivered++
		case errors.Is(err, push.ErrGone):
			if err := s.subs.Delete(ctx, sub.Endpoint); err != nil {
				problems = append(problems, err)
			}
		default:
			problems = append(problems, err)
		}
	}
	return delivered, errors.Join(problems...)
}

// SendTest sends one message to every browser of the user, for checking that
// notifications arrive. It reports how many push services accepted it.
func (s *Service) SendTest(ctx context.Context, userID string) (int, error) {
	return s.sendAll(ctx, userID, push.Message{ReminderID: TestID, Title: "This is a test", Body: "Try a button below.", Actions: []string{"done", "low"}})
}

// TestID marks the test message, whose answers are not saved.
const TestID = "test"

// lastAnswered tells, for the goal's last three reminders, whether each was
// answered: with a button, or by finishing a step on that day or later.
func (s *Service) lastAnswered(ctx context.Context, goalID string) ([]bool, error) {
	rows, err := s.pool.Query(ctx, `SELECT r.answer IS NOT NULL OR EXISTS
			(SELECT 1 FROM done_steps d WHERE d.goal_id = r.goal_id AND d.local_date >= r.local_date)
		FROM reminders r WHERE r.goal_id = $1 ORDER BY r.local_date DESC LIMIT $2`, goalID, silentLimit)
	if err != nil {
		return nil, fmt.Errorf("reminder: read answers: %w", err)
	}
	answered, err := pgx.CollectRows(rows, pgx.RowTo[bool])
	if err != nil {
		return nil, fmt.Errorf("reminder: read answers: %w", err)
	}
	return answered, nil
}

// Answer records a tap. "done" saves the step on the reminder's own date.
// "low" switches to the low step and returns the message to show instead.
func (s *Service) Answer(ctx context.Context, userID, reminderID, answer string) (*push.Message, error) {
	if answer != "done" && answer != "low" {
		return nil, ErrAnswer
	}
	if reminderID == TestID {
		if answer == "low" {
			return &push.Message{ReminderID: TestID, Title: "Low energy works", Body: "Now try Done.", Actions: []string{"done"}}, nil
		}
		return &push.Message{ReminderID: TestID, Title: "Done works", Body: "You're all set.", Actions: []string{}}, nil
	}
	var next *push.Message
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		var g goals.Goal
		var level string
		var date time.Time
		if err := tx.QueryRow(ctx, `SELECT g.id, g.title, g.step_low, r.level, r.local_date FROM reminders r JOIN goals g ON g.id = r.goal_id
			WHERE r.user_id = $1 AND r.id::text = $2 FOR UPDATE OF r`, userID, reminderID).
			Scan(&g.ID, &g.Title, &g.StepLow, &level, &date); err != nil {
			return err
		}
		if answer == "low" {
			next = new(push.Message)
			*next = message(reminderID, g, "low")
			_, err := tx.Exec(ctx, "UPDATE reminders SET answer = COALESCE(answer, 'low'), level = 'low' WHERE id::text = $1", reminderID)
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO done_steps (goal_id, local_date, level) VALUES ($1, $2, $3)
			ON CONFLICT DO NOTHING`, g.ID, date, level); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, "UPDATE reminders SET answer = 'done' WHERE id::text = $1", reminderID)
		return err
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("reminder: answer: %w", err)
	}
	return next, nil
}

func message(id string, g goals.Goal, level string) push.Message {
	m := push.Message{ReminderID: id, Title: g.Step(level), Body: g.Title, Actions: []string{"done"}}
	if level != "low" {
		m.Actions = append(m.Actions, "low")
	}
	return m
}
