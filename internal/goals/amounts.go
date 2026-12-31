package goals

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// Amount is something added to a goal with a number: money put aside, a book
// that is finished, or a debt that got smaller.
type Amount struct {
	// ID is a UUID the app makes, so adding it again after a lost answer
	// doesn't count it twice.
	ID     string  `json:"id"`
	Day    string  `json:"day"` // today when empty, or yesterday
	Amount float64 `json:"amount"`
}

// maxAmounts is how many amounts a goal takes for one day, so nobody can fill the disk.
const maxAmounts = 50

// AddAmount brings a goal with a number closer by an amount. That is also what
// was done for it that day.
func (s *Service) AddAmount(ctx context.Context, userID, goalID string, a Amount) error {
	var id pgtype.UUID
	if err := id.Scan(a.ID); err != nil {
		return &InvalidError{"id", "must be a UUID"}
	}
	if !validNumber(a.Amount) || a.Amount <= 0 {
		return &InvalidError{"amount", "Fill in a number above 0."}
	}
	today, _, err := s.today(ctx, userID)
	if err != nil {
		return err
	}
	date, err := recent(a.Day, today, 1)
	if err != nil {
		return err
	}
	return wrap("add amount", pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if err := lockGoal(ctx, tx, userID, goalID); err != nil {
			return err
		}
		var kind string
		if err := tx.QueryRow(ctx, "SELECT kind FROM goals WHERE id = $1", goalID).Scan(&kind); err != nil {
			return err
		}
		if kind != Number {
			return &InvalidError{"amount", "This goal has no number to add to."}
		}
		tag, err := tx.Exec(ctx, "INSERT INTO amounts (id, goal_id, local_date, amount, added_at) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (id) DO NOTHING",
			id, goalID, date, a.Amount, s.now())
		if err != nil || tag.RowsAffected() == 0 {
			return err
		}
		var count int
		if err := tx.QueryRow(ctx, "SELECT count(*) FROM amounts WHERE goal_id = $1 AND local_date = $2", goalID, date).Scan(&count); err != nil {
			return err
		}
		if count > maxAmounts {
			return &InvalidError{"amount", "That's a lot of amounts for one day. Add the rest tomorrow."}
		}
		if err := shift(ctx, tx, goalID, date, a.Amount); err != nil {
			return err
		}
		return s.Finish(ctx, tx, goalID, date, "medium", "")
	}))
}

// shift moves where a goal stands by an amount towards its target, or away from
// it when that is negative, on date and every day after it.
func shift(ctx context.Context, tx pgx.Tx, goalID string, date time.Time, by float64) error {
	if _, err := tx.Exec(ctx, `INSERT INTO checkins (goal_id, local_date, value)
		SELECT g.id, $2, COALESCE((SELECT value FROM checkins c WHERE c.goal_id = g.id AND c.value IS NOT NULL AND c.local_date < $2 ORDER BY c.local_date DESC LIMIT 1), g.start_value)
			FROM goals g WHERE g.id = $1 AND g.start_value IS NOT NULL
		ON CONFLICT (goal_id, local_date) DO UPDATE SET value = COALESCE(checkins.value, excluded.value), feeling = NULL`, goalID, date); err != nil {
		return err
	}
	_, err := tx.Exec(ctx, `UPDATE checkins c SET value = c.value + $3::float8 * sign(g.target_value - g.start_value)
		FROM goals g WHERE g.id = c.goal_id AND g.id = $1 AND c.local_date >= $2 AND c.value IS NOT NULL AND g.target_value IS NOT NULL`, goalID, date, by)
	return err
}

// takeBack removes what was added on date.
func takeBack(ctx context.Context, tx pgx.Tx, goalID string, date time.Time) error {
	var sum float64
	if err := tx.QueryRow(ctx, `WITH gone AS (DELETE FROM amounts WHERE goal_id = $1 AND local_date = $2 RETURNING amount)
		SELECT COALESCE(sum(amount), 0) FROM gone`, goalID, date).Scan(&sum); err != nil || sum == 0 {
		return err
	}
	return shift(ctx, tx, goalID, date, -sum)
}
