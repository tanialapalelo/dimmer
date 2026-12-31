package goals

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
)

// MaxBreakDays is how long one break can be.
const MaxBreakDays = 92

// timeOff is a break, both days included.
type timeOff struct {
	First, Last time.Time
}

type breaks []timeOff

// on reports whether day is a day off.
func (b breaks) on(day time.Time) bool {
	for _, t := range b {
		if !day.Before(t.First) && !day.After(t.Last) {
			return true
		}
	}
	return false
}

// workdays counts the days from first to last that aren't off.
func (b breaks) workdays(first, last time.Time) int {
	n := 0
	for day := first; !day.After(last); day = day.AddDate(0, 0, 1) {
		if !b.on(day) {
			n++
		}
	}
	return n
}

func (s *Service) breaks(ctx context.Context, userID string) (breaks, error) {
	return collect[timeOff](ctx, s, "SELECT first_day, last_day FROM breaks WHERE user_id = $1 ORDER BY first_day", userID)
}

// StartBreak takes days off from today until the day until, or changes the end
// of the break that is running.
func (s *Service) StartBreak(ctx context.Context, userID, until string) error {
	today, _, err := s.today(ctx, userID)
	if err != nil {
		return err
	}
	last, err := time.Parse(time.DateOnly, until)
	if err != nil || last.Before(today) || last.After(today.AddDate(0, 0, MaxBreakDays-1)) {
		return &InvalidError{"until", "Pick a day in the next three months."}
	}
	return wrap("start break", pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if err := lockUser(ctx, tx, userID); err != nil {
			return err
		}
		tag, err := tx.Exec(ctx, "UPDATE breaks SET last_day = $3 WHERE user_id = $1 AND $2 BETWEEN first_day AND last_day", userID, today, last)
		if err == nil && tag.RowsAffected() == 0 {
			_, err = tx.Exec(ctx, "INSERT INTO breaks (user_id, first_day, last_day) VALUES ($1, $2, $3)", userID, today, last)
		}
		if err != nil {
			return err
		}
		// Steps that Dimmer planned in the break move to after it.
		rows, err := tx.Query(ctx, `SELECT DISTINCT g.id::text FROM goals g JOIN pieces p ON p.goal_id = g.id
			WHERE g.user_id = $1 AND g.kind = 'project' AND p.done_on IS NULL AND NOT p.due_own AND p.due BETWEEN $2 AND $3`, userID, today, last)
		if err != nil {
			return err
		}
		inBreak, err := pgx.CollectRows(rows, pgx.RowTo[string])
		if err != nil {
			return err
		}
		for _, id := range inBreak {
			if err := s.spread(ctx, tx, id, today); err != nil {
				return err
			}
		}
		return weighWeek(ctx, tx, userID, today, false)
	}))
}

// EndBreak makes today a normal day again. The days off before it stay days off.
func (s *Service) EndBreak(ctx context.Context, userID string) error {
	today, _, err := s.today(ctx, userID)
	if err != nil {
		return err
	}
	return wrap("end break", pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if err := lockUser(ctx, tx, userID); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, "DELETE FROM breaks WHERE user_id = $1 AND first_day >= $2", userID, today); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, "UPDATE breaks SET last_day = $2::date - 1 WHERE user_id = $1 AND last_day >= $2", userID, today)
		return err
	}))
}

// BreakUntil returns the last day of the break that is running, or "".
func (s *Service) BreakUntil(ctx context.Context, userID string) (string, error) {
	today, _, err := s.today(ctx, userID)
	if err != nil {
		return "", err
	}
	off, err := s.breaks(ctx, userID)
	if err != nil {
		return "", err
	}
	for _, t := range off {
		if (breaks{t}).on(today) {
			return t.Last.Format(time.DateOnly), nil
		}
	}
	return "", nil
}

// IsOff reports whether day is a day off.
func (s *Service) IsOff(ctx context.Context, userID string, day time.Time) (bool, error) {
	off, err := s.breaks(ctx, userID)
	return off.on(day), err
}
