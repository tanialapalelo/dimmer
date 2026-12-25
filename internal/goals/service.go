// Package goals keeps each person's goals, their order, photos and finished steps.
package goals

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"image/jpeg"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	// Active is how many goals, from the top, send reminders. The rest wait.
	Active = 3
	// MaxGoals keeps one account from filling the database.
	MaxGoals = 20
	// MaxPhotoBytes is far above what the app sends after shrinking a photo.
	MaxPhotoBytes = 2 << 20
	maxPhotoSide  = 4096
)

// Errors a handler turns into an answer.
var (
	ErrNotFound = errors.New("goals: not found")
	ErrOrder    = errors.New("goals: the order must name every goal once")
	ErrPhoto    = errors.New("goals: the photo must be a JPEG of a normal size")
	ErrTooMany  = errors.New("goals: too many goals")
)

// InvalidError names the field that needs fixing.
type InvalidError struct {
	Field, Message string
}

func (e *InvalidError) Error() string { return "goals: " + e.Field + ": " + e.Message }

// Input is what a person fills in.
type Input struct {
	Title      string `json:"title"`
	Why        string `json:"why"`
	StepLow    string `json:"stepLow"`
	StepMedium string `json:"stepMedium"`
	StepFull   string `json:"stepFull"`
	Days       []int  `json:"days"`     // 1 = Monday ... 7 = Sunday
	RemindAt   string `json:"remindAt"` // "19:30"
}

// Goal is a saved goal with its progress.
type Goal struct {
	ID string `json:"id"`
	Input
	Steps        int   `json:"steps"`
	DoneToday    bool  `json:"doneToday"`
	PhotoVersion int64 `json:"photoVersion"` // 0 without a photo; changes with every new one
}

// Step returns the step for "low", "medium" or "full".
func (g Goal) Step(level string) string {
	switch level {
	case "low":
		return g.StepLow
	case "full":
		return g.StepFull
	default:
		return g.StepMedium
	}
}

// Service reads and writes goals. Every method takes the owner's ID, and a
// goal that belongs to someone else looks the same as one that doesn't exist.
type Service struct {
	pool *pgxpool.Pool
	now  func() time.Time
}

// New returns a Service.
func New(pool *pgxpool.Pool, now func() time.Time) *Service {
	return &Service{pool: pool, now: now}
}

// List returns the user's goals, highest priority first.
func (s *Service) List(ctx context.Context, userID string) ([]Goal, error) {
	today, err := s.today(ctx, userID)
	if err != nil {
		return nil, err
	}
	rows, err := s.pool.Query(ctx, `SELECT g.id, g.title, g.why, g.step_low, g.step_medium, g.step_full, g.days, g.remind_at,
			(SELECT count(*) FROM done_steps d WHERE d.goal_id = g.id),
			EXISTS (SELECT 1 FROM done_steps d WHERE d.goal_id = g.id AND d.local_date = $2),
			COALESCE((extract(epoch FROM g.photo_updated_at) * 1000)::bigint, 0)
		FROM goals g WHERE g.user_id = $1 ORDER BY g.position, g.created_at`, userID, today)
	if err != nil {
		return nil, fmt.Errorf("goals: list: %w", err)
	}
	list, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Goal, error) {
		var g Goal
		err := row.Scan(&g.ID, &g.Title, &g.Why, &g.StepLow, &g.StepMedium, &g.StepFull, &g.Days, &g.RemindAt,
			&g.Steps, &g.DoneToday, &g.PhotoVersion)
		return g, err
	})
	if err != nil {
		return nil, fmt.Errorf("goals: list: %w", err)
	}
	return list, nil
}

// DoneStep is one finished step on the person's own calendar.
type DoneStep struct {
	GoalID string `json:"goalId"`
	Date   string `json:"date"` // "2027-01-05"
}

// History is one month of finished steps.
type History struct {
	Steps   []DoneStep `json:"steps"`
	Earlier bool       `json:"earlier"` // whether any month before this one has steps
}

// History returns the steps finished in a month like "2027-01", by day and then priority.
func (s *Service) History(ctx context.Context, userID, month string) (History, error) {
	from, err := time.Parse("2006-01", month)
	if err != nil {
		return History{}, &InvalidError{Field: "month", Message: "must look like 2027-01"}
	}
	h := History{}
	err = s.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM done_steps d JOIN goals g ON g.id = d.goal_id
		WHERE g.user_id = $1 AND d.local_date < $2)`, userID, from).Scan(&h.Earlier)
	if err != nil {
		return History{}, wrap("history", err)
	}
	rows, err := s.pool.Query(ctx, `SELECT d.goal_id::text, to_char(d.local_date, 'YYYY-MM-DD')
		FROM done_steps d JOIN goals g ON g.id = d.goal_id
		WHERE g.user_id = $1 AND d.local_date >= $2 AND d.local_date < $3
		ORDER BY d.local_date, g.position, g.created_at`, userID, from, from.AddDate(0, 1, 0))
	if err != nil {
		return History{}, wrap("history", err)
	}
	h.Steps, err = pgx.CollectRows(rows, pgx.RowToStructByPos[DoneStep])
	return h, wrap("history", err)
}

// Create adds a goal below the others.
func (s *Service) Create(ctx context.Context, userID string, in Input) (Goal, error) {
	in, err := clean(in)
	if err != nil {
		return Goal{}, err
	}
	g := Goal{Input: in}
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if err := lockUser(ctx, tx, userID); err != nil {
			return err
		}
		var count, last int
		if err := tx.QueryRow(ctx, "SELECT count(*), COALESCE(max(position), 0) FROM goals WHERE user_id = $1", userID).Scan(&count, &last); err != nil {
			return err
		}
		if count >= MaxGoals {
			return ErrTooMany
		}
		return tx.QueryRow(ctx, `INSERT INTO goals (user_id, title, why, step_low, step_medium, step_full, days, remind_at, position)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
			userID, in.Title, in.Why, in.StepLow, in.StepMedium, in.StepFull, in.Days, in.RemindAt, last+1).Scan(&g.ID)
	})
	return g, wrap("create", err)
}

// Update changes what a goal says and when it reminds.
func (s *Service) Update(ctx context.Context, userID, goalID string, in Input) (Goal, error) {
	in, err := clean(in)
	if err != nil {
		return Goal{}, err
	}
	err = s.one(ctx, "update", `UPDATE goals SET title = $3, why = $4, step_low = $5, step_medium = $6, step_full = $7, days = $8, remind_at = $9
		WHERE user_id = $1 AND id::text = $2`,
		userID, goalID, in.Title, in.Why, in.StepLow, in.StepMedium, in.StepFull, in.Days, in.RemindAt)
	return Goal{ID: goalID, Input: in}, err
}

// Delete removes a goal with its photo and steps.
func (s *Service) Delete(ctx context.Context, userID, goalID string) error {
	return s.one(ctx, "delete", "DELETE FROM goals WHERE user_id = $1 AND id::text = $2", userID, goalID)
}

// Reorder saves a new priority order; ids must name every goal exactly once.
func (s *Service) Reorder(ctx context.Context, userID string, ids []string) error {
	return wrap("reorder", pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if err := lockUser(ctx, tx, userID); err != nil {
			return err
		}
		rows, err := tx.Query(ctx, "SELECT id::text FROM goals WHERE user_id = $1", userID)
		if err != nil {
			return err
		}
		have, err := pgx.CollectRows(rows, pgx.RowTo[string])
		if err != nil {
			return err
		}
		want := slices.Clone(ids)
		slices.Sort(want)
		slices.Sort(have)
		if len(ids) == 0 || !slices.Equal(want, have) {
			return ErrOrder
		}
		_, err = tx.Exec(ctx, `UPDATE goals SET position = o.n FROM unnest($2::text[]) WITH ORDINALITY AS o(id, n)
			WHERE goals.id::text = o.id AND goals.user_id = $1`, userID, ids)
		return err
	}))
}

// SetPhoto stores a goal's photo.
func (s *Service) SetPhoto(ctx context.Context, userID, goalID string, data []byte) error {
	if len(data) > MaxPhotoBytes {
		return ErrPhoto
	}
	c, err := jpeg.DecodeConfig(bytes.NewReader(data))
	if err != nil || c.Width > maxPhotoSide || c.Height > maxPhotoSide {
		return ErrPhoto
	}
	return s.one(ctx, "set photo", "UPDATE goals SET photo = $3, photo_updated_at = $4 WHERE user_id = $1 AND id::text = $2",
		userID, goalID, data, s.now())
}

// Photo returns a goal's photo.
func (s *Service) Photo(ctx context.Context, userID, goalID string) ([]byte, error) {
	var data []byte
	err := s.pool.QueryRow(ctx, "SELECT photo FROM goals WHERE user_id = $1 AND id::text = $2 AND photo IS NOT NULL", userID, goalID).Scan(&data)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	return data, wrap("photo", err)
}

// MarkDone records today's step. A second one the same day changes nothing.
func (s *Service) MarkDone(ctx context.Context, userID, goalID, level string) error {
	if !ValidLevel(level) {
		return &InvalidError{Field: "level", Message: "must be low, medium or full"}
	}
	today, err := s.today(ctx, userID)
	if err != nil {
		return err
	}
	// DO UPDATE to the same value, so "already done" and "not yours" can be told apart.
	return s.one(ctx, "mark done", `INSERT INTO done_steps (goal_id, local_date, level)
		SELECT id, $3, $4 FROM goals WHERE user_id = $1 AND id::text = $2
		ON CONFLICT (goal_id, local_date) DO UPDATE SET level = done_steps.level`, userID, goalID, today, level)
}

// UndoDone removes today's step, if there is one.
func (s *Service) UndoDone(ctx context.Context, userID, goalID string) error {
	today, err := s.today(ctx, userID)
	if err != nil {
		return err
	}
	var owned bool
	err = s.pool.QueryRow(ctx, `WITH goal AS (SELECT id FROM goals WHERE user_id = $1 AND id::text = $2),
		gone AS (DELETE FROM done_steps WHERE goal_id IN (SELECT id FROM goal) AND local_date = $3)
		SELECT EXISTS (SELECT 1 FROM goal)`, userID, goalID, today).Scan(&owned)
	if err == nil && !owned {
		return ErrNotFound
	}
	return wrap("undo", err)
}

// ValidLevel reports whether level is one of the three energy levels.
func ValidLevel(level string) bool {
	return level == "low" || level == "medium" || level == "full"
}

// today is the date on the user's own calendar.
func (s *Service) today(ctx context.Context, userID string) (time.Time, error) {
	var tz string
	if err := s.pool.QueryRow(ctx, "SELECT timezone FROM users WHERE id = $1", userID).Scan(&tz); err != nil {
		return time.Time{}, fmt.Errorf("goals: read time zone: %w", err)
	}
	loc, err := time.LoadLocation(tz)
	if err != nil {
		return time.Time{}, fmt.Errorf("goals: time zone: %w", err)
	}
	return LocalDate(s.now().In(loc)), nil
}

// LocalDate drops the clock and keeps the calendar date.
func LocalDate(t time.Time) time.Time {
	y, m, d := t.Date()
	return time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
}

// one runs a statement that must touch exactly one goal.
func (s *Service) one(ctx context.Context, what, sql string, args ...any) error {
	tag, err := s.pool.Exec(ctx, sql, args...)
	if err == nil && tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return wrap(what, err)
}

func lockUser(ctx context.Context, tx pgx.Tx, userID string) error {
	_, err := tx.Exec(ctx, "SELECT 1 FROM users WHERE id = $1 FOR UPDATE", userID)
	return err
}

func wrap(what string, err error) error {
	if err == nil || errors.Is(err, ErrOrder) || errors.Is(err, ErrTooMany) {
		return err
	}
	return fmt.Errorf("goals: %s: %w", what, err)
}

func clean(in Input) (Input, error) {
	for _, f := range []struct {
		name string
		text *string
		max  int
	}{
		{"title", &in.Title, 80}, {"why", &in.Why, 200},
		{"stepLow", &in.StepLow, 120}, {"stepMedium", &in.StepMedium, 120}, {"stepFull", &in.StepFull, 120},
	} {
		*f.text = strings.TrimSpace(*f.text)
		switch {
		case *f.text == "":
			return in, &InvalidError{f.name, "Fill this in first."}
		case utf8.RuneCountInString(*f.text) > f.max:
			return in, &InvalidError{f.name, fmt.Sprintf("Keep this under %d characters.", f.max+1)}
		case !utf8.ValidString(*f.text) || strings.ContainsFunc(*f.text, unicode.IsControl):
			return in, &InvalidError{f.name, "This has characters that can't be saved."}
		}
	}
	in.Days = slices.Clone(in.Days)
	slices.Sort(in.Days)
	if len(in.Days) == 0 || in.Days[0] < 1 || in.Days[len(in.Days)-1] > 7 || len(slices.Compact(slices.Clone(in.Days))) != len(in.Days) {
		return in, &InvalidError{"days", "Pick at least one day."}
	}
	if _, err := time.Parse("15:04", in.RemindAt); err != nil || len(in.RemindAt) != 5 {
		return in, &InvalidError{"remindAt", "Pick a time."}
	}
	return in, nil
}
