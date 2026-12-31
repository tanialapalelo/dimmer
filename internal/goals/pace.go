package goals

import (
	"context"

	"github.com/jackc/pgx/v5"
)

// AsksPace reports whether someone's first week is over and nobody has asked
// yet if the plan fits. Days off come first: then there is nothing to say.
func (s *Service) AsksPace(ctx context.Context, userID string) (bool, error) {
	today, tz, err := s.today(ctx, userID)
	if err != nil {
		return false, err
	}
	var asks bool
	err = s.pool.QueryRow(ctx, `SELECT u.pace_said_on IS NULL
			AND EXISTS (SELECT 1 FROM goals g WHERE g.user_id = u.id AND g.reached_on IS NULL AND g.per_week > 0 AND g.kind = 'habit')
			AND (SELECT min((g.created_at AT TIME ZONE $3)::date) FROM goals g WHERE g.user_id = u.id) <= $2::date - 7
			AND NOT EXISTS (SELECT 1 FROM breaks b WHERE b.user_id = u.id AND $2 BETWEEN b.first_day AND b.last_day)
		FROM users u WHERE u.id = $1`, userID, today, tz).Scan(&asks)
	return asks, wrap("ask pace", err)
}

// renamed is the name of a goal with another number of days in it, so
// "Exercise 3 times a week" stays true. Other names stay as they are.
func renamed(days string) string {
	return `regexp_replace(regexp_replace(CASE WHEN per_week = 1 THEN replace(title, 'once a week', '1 times a week') ELSE title END,
		'\m' || per_week || '( times a week|x seminggu)', (` + days + `) || '\1'), '\m1 times a week', 'once a week')`
}

// SetPace saves the answer and changes the plan by it: "less" takes one day a
// week off every habit that has more, "more" adds one. Days that someone chose
// themselves only go when the plan is too much, the last one first.
func (s *Service) SetPace(ctx context.Context, userID, pace string) error {
	var change string
	switch pace {
	case "less":
		change = `UPDATE goals SET per_week = per_week - 1, title = ` + renamed("per_week - 1") + `, days = days[:cardinality(days) - 1]
			WHERE user_id = $1 AND kind = 'habit' AND reached_on IS NULL AND per_week > 1`
	case "more":
		change = `UPDATE goals SET per_week = per_week + 1, title = ` + renamed("per_week + 1") + `
			WHERE user_id = $1 AND kind = 'habit' AND reached_on IS NULL AND per_week BETWEEN 1 AND 6 AND days IS NULL`
	case "right":
	default:
		return &InvalidError{"pace", "must be less, right or more"}
	}
	today, _, err := s.today(ctx, userID)
	if err != nil {
		return err
	}
	return wrap("set pace", pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if err := lockUser(ctx, tx, userID); err != nil {
			return err
		}
		// Only the first answer counts, so tapping twice changes nothing more.
		tag, err := tx.Exec(ctx, "UPDATE users SET pace_said_on = $2 WHERE id = $1 AND pace_said_on IS NULL", userID, today)
		if err != nil || tag.RowsAffected() == 0 || change == "" {
			return err
		}
		if _, err := tx.Exec(ctx, change, userID); err != nil {
			return err
		}
		return weighWeek(ctx, tx, userID, today, false)
	}))
}
