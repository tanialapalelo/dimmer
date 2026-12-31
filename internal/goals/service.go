// Package goals keeps each person's goals, their order, photos and finished steps.
package goals

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"image/jpeg"
	"math"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	// MaxGoals keeps one account from filling the database.
	MaxGoals = 20
	// MaxPhotoBytes is far above what the app sends after shrinking a photo.
	MaxPhotoBytes = 1 << 20
	// MaxPhotosBytes is how much one person's photos may take together.
	MaxPhotosBytes = 12 << 20
	maxPhotoSide   = 4096
)

// Errors a handler turns into an answer.
var (
	ErrNotFound = errors.New("goals: not found")
	ErrOrder    = errors.New("goals: the order must name every goal once")
	ErrPhoto    = errors.New("goals: the photo must be a JPEG of a normal size")
	ErrTooMany  = errors.New("goals: too many goals")
	ErrPhotos   = errors.New("goals: the photos take too much room together")
)

// Topics are what a goal can be about. The app has photos for each.
var Topics = []string{"", "money", "run", "food", "move", "read", "travel", "work", "care", "calm", "people",
	"study", "language", "job", "business", "content", "code", "write", "debt", "home", "wedding",
	"kids", "sleep", "weight", "faith", "phone", "tidy", "music", "art", "drive", "quit"}

// InvalidError names the field that needs fixing.
type InvalidError struct {
	Field, Message string
}

func (e *InvalidError) Error() string { return "goals: " + e.Field + ": " + e.Message }

// Input is what a person fills in.
type Input struct {
	Title      string   `json:"title"`
	Why        string   `json:"why"`  // may be empty
	Line       string   `json:"line"` // the sentence on the vision board; may be empty
	StepLow    string   `json:"stepLow"`
	StepMedium string   `json:"stepMedium"`
	StepFull   string   `json:"stepFull"`
	PerWeek    int      `json:"perWeek"`  // 0 is a goal that rests: on the board, without days
	Deadline   *string  `json:"deadline"` // "2027-12-31"
	Start      *float64 `json:"start"`    // where a goal with a number began
	Target     *float64 `json:"target"`
	Unit       string   `json:"unit"`
	Topic      string   `json:"topic"` // one of Topics; empty lets the app look at the title
	// Key is a UUID the app makes for a new goal, so saving it again after a
	// lost answer doesn't make a second one. It becomes the goal's ID.
	Key string `json:"key,omitempty"`
}

// Goal is a saved goal with its progress.
type Goal struct {
	ID string `json:"id"`
	Input
	Steps        int      `json:"steps"`
	DoneToday    bool     `json:"doneToday"`
	DoneStep     string   `json:"doneStep"`     // what was done today, empty before that
	PhotoVersion int64    `json:"photoVersion"` // 0 without a photo; changes with every new one
	Started      string   `json:"started"`      // the day the goal was made
	Value        *float64 `json:"value"`        // the latest number, for a goal that has one
	CheckedIn    *string  `json:"checkedIn"`    // the day of the latest check-in
	Pieces       []Piece  `json:"pieces"`
	Next         *Piece   `json:"next"` // the first small piece that isn't done
	Week         []Day    `json:"week"` // finished and planned days, this week only
	// Yesterday is set when yesterday had a step for this goal, so one that was
	// done but not ticked can still be.
	Yesterday *Yesterday `json:"yesterday"`
	Reached   *string    `json:"reached"` // the day the person said it is reached; it gets no days from then on
	Note      string     `json:"note"`    // what was written about today
	days      int        // how many days a week it really gets, next to the other goals
}

// Yesterday is a goal's step of the day before.
type Yesterday struct {
	Done bool   `json:"done"`
	Step string `json:"step"` // what was done, empty before that
}

// Step returns the step for "low", "medium" or "full". On a day with enough
// energy the next piece comes first.
func (g Goal) Step(level string) string {
	switch {
	case level == "low":
		return g.StepLow
	case g.Next != nil:
		return g.Next.Title
	case level == "full":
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
	today, tz, err := s.today(ctx, userID)
	if err != nil {
		return nil, err
	}
	return s.listOn(ctx, userID, tz, today)
}

// ListOn returns the user's goals as they are planned on another day.
func (s *Service) ListOn(ctx context.Context, userID string, day time.Time) ([]Goal, error) {
	_, tz, err := s.today(ctx, userID)
	if err != nil {
		return nil, err
	}
	return s.listOn(ctx, userID, tz, day)
}

func (s *Service) listOn(ctx context.Context, userID, tz string, today time.Time) ([]Goal, error) {
	pieces, err := s.pieces(ctx, userID)
	if err != nil {
		return nil, err
	}
	off, err := s.breaks(ctx, userID)
	if err != nil {
		return nil, err
	}
	yesterday := today.AddDate(0, 0, -1)
	var weeks, before []week // this week, and the week of yesterday as it was then
	var steps []string       // what was done yesterday
	rows, err := s.pool.Query(ctx, `SELECT g.id, g.title, g.why, g.line, g.step_low, g.step_medium, g.step_full, g.per_week,
			to_char(g.deadline, 'YYYY-MM-DD'), g.start_value, g.target_value, g.unit, g.topic,
			(SELECT count(*) FROM done_steps d WHERE d.goal_id = g.id),
			`+stepOn+"$2), ''), "+stepOn+`$2::date - 1), ''),
			COALESCE((extract(epoch FROM g.photo_updated_at) * 1000)::bigint, 0),
			(g.created_at AT TIME ZONE $4)::date,
			(SELECT value FROM checkins c WHERE c.goal_id = g.id AND c.value IS NOT NULL ORDER BY c.local_date DESC LIMIT 1),
			(SELECT to_char(max(local_date), 'YYYY-MM-DD') FROM checkins c WHERE c.goal_id = g.id),
			ARRAY(SELECT local_date FROM done_steps d WHERE d.goal_id = g.id AND d.local_date >= $3::date AND d.local_date < $5::date),
			ARRAY(SELECT local_date FROM skips k WHERE k.goal_id = g.id AND k.local_date >= $3::date AND k.local_date < $5::date),
			g.reached_on,
			COALESCE((SELECT n.note FROM notes n WHERE n.goal_id = g.id AND n.local_date = $2), '')
		FROM goals g WHERE g.user_id = $1 ORDER BY g.position, g.created_at`, userID, today, Monday(yesterday), tz, Monday(today).AddDate(0, 0, 7))
	if err != nil {
		return nil, fmt.Errorf("goals: list: %w", err)
	}
	list, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Goal, error) {
		var g Goal
		var w week
		var did string
		var reached *time.Time
		err := row.Scan(&g.ID, &g.Title, &g.Why, &g.Line, &g.StepLow, &g.StepMedium, &g.StepFull, &g.PerWeek,
			&g.Deadline, &g.Start, &g.Target, &g.Unit, &g.Topic,
			&g.Steps, &g.DoneStep, &did, &g.PhotoVersion, &w.started, &g.Value, &g.CheckedIn, &w.done, &w.skipped, &reached, &g.Note)
		w.perWeek = g.PerWeek
		g.DoneToday = g.DoneStep != ""
		if reached != nil {
			g.Reached = new(reached.Format(time.DateOnly))
		}
		weeks = append(weeks, w.between(Monday(today), Monday(today).AddDate(0, 0, 6), reached))
		before = append(before, w.between(Monday(yesterday), yesterday, reached))
		steps = append(steps, did)
		g.Started = w.started.Format(time.DateOnly)
		g.Pieces = append([]Piece{}, pieces[g.ID]...) // [] instead of null
		g.Next = next(g.Pieces)
		return g, err
	})
	if err != nil {
		return nil, fmt.Errorf("goals: list: %w", err)
	}
	for i, days := range plan(weeks, today, off) {
		list[i].Week = days
	}
	for i, days := range allot(weeks) {
		list[i].days = days
	}
	for i, days := range plan(before, yesterday, off) {
		if slices.ContainsFunc(days, func(d Day) bool { return d.Date == yesterday.Format(time.DateOnly) }) {
			list[i].Yesterday = &Yesterday{Done: steps[i] != "", Step: steps[i]}
		}
	}
	return list, nil
}

// stepOn reads what was done for goal g on the day that follows it.
const stepOn = `COALESCE((SELECT COALESCE(p.title, CASE d.level WHEN 'low' THEN g.step_low WHEN 'full' THEN g.step_full ELSE g.step_medium END)
	FROM done_steps d LEFT JOIN pieces p ON p.id = d.piece_id WHERE d.goal_id = g.id AND d.local_date = `

// between is the week with only what happened from first to last. A goal that
// was reached by then asks for nothing more.
func (w week) between(first, last time.Time, reached *time.Time) week {
	other := func(day time.Time) bool { return day.Before(first) || day.After(last) }
	w.done = slices.DeleteFunc(slices.Clone(w.done), other)
	w.skipped = slices.DeleteFunc(slices.Clone(w.skipped), other)
	if reached != nil && !reached.After(last) {
		w.perWeek = 0
	}
	return w
}

// DoneStep is one finished step on the person's own calendar.
type DoneStep struct {
	GoalID string `json:"goalId"`
	Date   string `json:"date"` // "2027-01-05"
}

// History is one month or year of finished steps.
type History struct {
	Steps   []DoneStep `json:"steps"`
	Earlier bool       `json:"earlier"` // whether there are steps before it
}

// History returns the steps finished in a month like "2027-01" or a year like
// "2027", by day and then priority.
func (s *Service) History(ctx context.Context, userID, period string) (History, error) {
	from, err := time.Parse("2006-01", period)
	to := from.AddDate(0, 1, 0)
	if err != nil {
		if from, err = time.Parse("2006", period); err != nil {
			return History{}, &InvalidError{Field: "month", Message: "must look like 2027-01, or 2027 for a year"}
		}
		to = from.AddDate(1, 0, 0)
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
		ORDER BY d.local_date, g.position, g.created_at`, userID, from, to)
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
	key := pgtype.UUID{}
	if in.Key != "" {
		if err := key.Scan(in.Key); err != nil {
			return Goal{}, &InvalidError{"key", "must be a UUID"}
		}
		in.Key = ""
		if g, err := s.Update(ctx, userID, key.String(), in); !errors.Is(err, ErrNotFound) {
			return g, err // it was saved before
		}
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
		return tx.QueryRow(ctx, `INSERT INTO goals (user_id, title, why, line, step_low, step_medium, step_full, per_week, deadline, start_value, target_value, unit, position, created_at, id, topic)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::text::date, $10, $11, $12, $13, $14, COALESCE($15, gen_random_uuid()), $16) RETURNING id`,
			userID, in.Title, in.Why, in.Line, in.StepLow, in.StepMedium, in.StepFull, in.PerWeek, in.Deadline, in.Start, in.Target, in.Unit, last+1, s.now(), key, in.Topic).Scan(&g.ID)
	})
	return g, wrap("create", err)
}

// Update changes what a goal says and how often it gets a day.
func (s *Service) Update(ctx context.Context, userID, goalID string, in Input) (Goal, error) {
	in, err := clean(in)
	if err != nil {
		return Goal{}, err
	}
	err = s.one(ctx, "update", `UPDATE goals SET title = $3, why = $4, line = $5, step_low = $6, step_medium = $7, step_full = $8,
			per_week = $9, deadline = $10::text::date, start_value = $11, target_value = $12, unit = $13, topic = $14
		WHERE user_id = $1 AND id = $2`,
		userID, goalID, in.Title, in.Why, in.Line, in.StepLow, in.StepMedium, in.StepFull, in.PerWeek, in.Deadline, in.Start, in.Target, in.Unit, in.Topic)
	return Goal{ID: goalID, Input: in}, err
}

// Delete removes a goal with its photo and steps.
func (s *Service) Delete(ctx context.Context, userID, goalID string) error {
	return s.one(ctx, "delete", "DELETE FROM goals WHERE user_id = $1 AND id = $2", userID, goalID)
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
	if !validPhoto(data) {
		return ErrPhoto
	}
	return wrap("set photo", pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if err := lockUser(ctx, tx, userID); err != nil {
			return err
		}
		if err := lockGoal(ctx, tx, userID, goalID); err != nil {
			return err
		}
		if err := roomFor(ctx, tx, userID, strings.ToLower(goalID), data); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, "UPDATE goals SET photo = $2, photo_updated_at = $3 WHERE id = $1", goalID, data, s.now())
		return err
	}))
}

// validPhoto reports whether data is a JPEG of a normal size.
func validPhoto(data []byte) bool {
	if len(data) > MaxPhotoBytes {
		return false
	}
	c, err := jpeg.DecodeConfig(bytes.NewReader(data))
	return err == nil && c.Width <= maxPhotoSide && c.Height <= maxPhotoSide
}

// Photo returns a goal's photo.
func (s *Service) Photo(ctx context.Context, userID, goalID string) ([]byte, error) {
	var data []byte
	err := s.pool.QueryRow(ctx, "SELECT photo FROM goals WHERE user_id = $1 AND id = $2 AND photo IS NOT NULL", userID, goalID).Scan(&data)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	return data, wrap("photo", err)
}

// SetReached says that a goal is reached, or that it isn't after all.
func (s *Service) SetReached(ctx context.Context, userID, goalID string, reached bool) error {
	today, _, err := s.today(ctx, userID)
	if err != nil {
		return err
	}
	return wrap("set reached", pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if err := lockGoal(ctx, tx, userID, goalID); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, "UPDATE goals SET reached_on = CASE WHEN $2 THEN COALESCE(reached_on, $3::date) END WHERE id = $1", goalID, reached, today); err != nil {
			return err
		}
		return weighWeek(ctx, tx, userID, today, false)
	}))
}

// recent reads a day that may still be changed: today, which is also what empty
// means, or one of the days just before it.
func recent(day string, today time.Time, back int) (time.Time, error) {
	if day == "" {
		return today, nil
	}
	d, err := time.Parse(time.DateOnly, day)
	if err != nil || d.After(today) || d.Before(today.AddDate(0, 0, -back)) {
		return d, &InvalidError{"day", "That day can't be changed any more."}
	}
	return d, nil
}

// MarkDone records the step of today or yesterday, and finishes the piece it
// was about, if any. A second one for the same day changes nothing.
func (s *Service) MarkDone(ctx context.Context, userID, goalID, day, level, pieceID string) error {
	if !ValidLevel(level) {
		return &InvalidError{Field: "level", Message: "must be low, medium or full"}
	}
	today, _, err := s.today(ctx, userID)
	if err != nil {
		return err
	}
	date, err := recent(day, today, 1)
	if err != nil {
		return err
	}
	return wrap("mark done", pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if err := lockGoal(ctx, tx, userID, goalID); err != nil {
			return err
		}
		return Finish(ctx, tx, goalID, date, level, pieceID)
	}))
}

// Finish saves a step inside tx. The caller has checked whose goal it is. A low
// step is a smaller thing than the piece, so it leaves the piece open.
func Finish(ctx context.Context, tx pgx.Tx, goalID string, date time.Time, level, pieceID string) error {
	tag, err := tx.Exec(ctx, `INSERT INTO done_steps (goal_id, local_date, level) SELECT id, $2, $3 FROM goals WHERE id = $1
		ON CONFLICT DO NOTHING`, goalID, date, level)
	if err != nil || tag.RowsAffected() == 0 {
		return err
	}
	if err := keepWeek(ctx, tx, goalID, date, false); err != nil {
		return err
	}
	if level == "low" || pieceID == "" {
		return nil
	}
	_, err = tx.Exec(ctx, `WITH piece AS (UPDATE pieces p SET done_on = $2 WHERE p.id = $3 AND p.goal_id = $1 AND p.done_on IS NULL
			AND NOT EXISTS (SELECT 1 FROM pieces c WHERE c.parent_id = p.id) RETURNING p.id)
		UPDATE done_steps SET piece_id = piece.id FROM piece WHERE goal_id = $1 AND local_date = $2`, goalID, date, pieceID)
	return err
}

// UndoDone removes the step of today or yesterday, if there is one, and opens its piece again.
func (s *Service) UndoDone(ctx context.Context, userID, goalID, day string) error {
	today, _, err := s.today(ctx, userID)
	if err != nil {
		return err
	}
	date, err := recent(day, today, 1)
	if err != nil {
		return err
	}
	return wrap("undo", pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if err := lockGoal(ctx, tx, userID, goalID); err != nil {
			return err
		}
		var gone int
		err := tx.QueryRow(ctx, `WITH gone AS (DELETE FROM done_steps WHERE goal_id = $1 AND local_date = $2 RETURNING piece_id),
			reopened AS (UPDATE pieces SET done_on = NULL FROM gone WHERE pieces.id = gone.piece_id)
			SELECT count(*) FROM gone`, goalID, date).Scan(&gone)
		if err != nil || gone == 0 {
			return err
		}
		return keepWeek(ctx, tx, goalID, date, true)
	}))
}

// NotToday moves today's step to another day of the week.
func (s *Service) NotToday(ctx context.Context, userID, goalID string) error {
	today, _, err := s.today(ctx, userID)
	if err != nil {
		return err
	}
	return s.one(ctx, "not today", `INSERT INTO skips (goal_id, local_date) SELECT id, $3 FROM goals WHERE user_id = $1 AND id = $2
		ON CONFLICT (goal_id, local_date) DO UPDATE SET local_date = excluded.local_date`, userID, goalID, today)
}

// ValidLevel reports whether level is one of the three energy levels.
func ValidLevel(level string) bool {
	return level == "low" || level == "medium" || level == "full"
}

// Today returns the date on the user's own calendar.
func (s *Service) Today(ctx context.Context, userID string) (time.Time, error) {
	date, _, err := s.today(ctx, userID)
	return date, err
}

// today is the date on the user's own calendar, and the time zone it comes from.
func (s *Service) today(ctx context.Context, userID string) (date time.Time, tz string, err error) {
	if err := s.pool.QueryRow(ctx, "SELECT timezone FROM users WHERE id = $1", userID).Scan(&tz); err != nil {
		return date, tz, fmt.Errorf("goals: read time zone: %w", err)
	}
	loc, err := time.LoadLocation(tz)
	if err != nil {
		return date, tz, fmt.Errorf("goals: time zone: %w", err)
	}
	return LocalDate(s.now().In(loc)), tz, nil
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

// lockGoal makes sure the goal is the user's, and that its changes come one by one.
func lockGoal(ctx context.Context, tx pgx.Tx, userID, goalID string) error {
	tag, err := tx.Exec(ctx, "SELECT 1 FROM goals WHERE user_id = $1 AND id = $2 FOR UPDATE", userID, goalID)
	if err == nil && tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return err
}

// lockUser lets one change to a board happen at a time, and notes that it is
// in use: a board that nothing was ever put on is removed after a day.
func lockUser(ctx context.Context, tx pgx.Tx, userID string) error {
	_, err := tx.Exec(ctx, "UPDATE users SET started = true WHERE id = $1", userID)
	return err
}

func wrap(what string, err error) error {
	if BadID(err) {
		return ErrNotFound
	}
	if err == nil || errors.Is(err, ErrPhotos) || errors.Is(err, ErrBoardPhotos) || errors.Is(err, ErrNotFound) || errors.Is(err, ErrOrder) || errors.Is(err, ErrTooMany) || errors.Is(err, ErrTooManyTodos) {
		return err
	}
	return fmt.Errorf("goals: %s: %w", what, err)
}

// BadID reports whether the database refused an ID because it is no UUID.
// Nothing has such an ID, so it is the same as "not found".
func BadID(err error) bool {
	var refused *pgconn.PgError
	return errors.As(err, &refused) && refused.Code == "22P02"
}

func clean(in Input) (Input, error) {
	for _, f := range []struct {
		name     string
		text     *string
		max      int
		optional bool
	}{
		{"title", &in.Title, 80, false}, {"why", &in.Why, 200, true}, {"line", &in.Line, 60, true}, {"unit", &in.Unit, 12, true},
		{"stepLow", &in.StepLow, 120, false}, {"stepMedium", &in.StepMedium, 120, false}, {"stepFull", &in.StepFull, 120, false},
	} {
		text, problem := cleanText(*f.text, f.max)
		if problem != "" {
			return in, &InvalidError{f.name, problem}
		}
		if text == "" && !f.optional {
			return in, &InvalidError{f.name, "Fill this in first."}
		}
		*f.text = text
	}
	if !slices.Contains(Topics, in.Topic) {
		return in, &InvalidError{"topic", "isn't known"}
	}
	if in.PerWeek < 0 || in.PerWeek > 7 {
		return in, &InvalidError{"perWeek", "Pick 0 to 7 times a week."}
	}
	if in.Deadline != nil {
		if d, err := time.Parse(time.DateOnly, *in.Deadline); err != nil || d.Year() < 2000 || d.Year() > 2100 {
			return in, &InvalidError{"deadline", "Pick a date."}
		}
	}
	if in.Target == nil {
		in.Start, in.Unit = nil, ""
		return in, nil
	}
	if in.Start == nil {
		in.Start = new(float64)
	}
	if !validNumber(*in.Target) || !validNumber(*in.Start) {
		return in, &InvalidError{"target", "That number is too large."}
	}
	if *in.Target == *in.Start {
		return in, &InvalidError{"target", "Pick a number that differs from where you are now."}
	}
	return in, nil
}

func validNumber(n float64) bool { return !math.IsNaN(n) && math.Abs(n) <= 1e15 }

// cleanText trims a line of text and tells what is wrong with it, if anything.
func cleanText(text string, longest int) (cleaned, problem string) {
	text = strings.TrimSpace(text)
	switch {
	case utf8.RuneCountInString(text) > longest:
		return "", fmt.Sprintf("Keep this under %d characters.", longest+1)
	case !utf8.ValidString(text) || strings.ContainsFunc(text, unicode.IsControl):
		return "", "This has characters that can't be saved."
	}
	return text, ""
}
