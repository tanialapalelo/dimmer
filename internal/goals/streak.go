package goals

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
)

// Streak counts weeks, not days: resting is part of the plan. A week is kept
// once half of its plan is done, on any energy. One missed week is forgiven,
// two in a row start a new streak.
type Streak struct {
	Weeks int    `json:"weeks"`
	Kept  bool   `json:"kept"` // this week
	ToGo  int    `json:"toGo"` // steps that still keep this week
	Past  []bool `json:"past"` // up to seven weeks before this one, oldest first
}

// weekSteps counts the steps of user $1 in the week from Monday $2, and how many keep it.
const weekSteps = `SELECT
	(SELECT count(*) FROM done_steps d JOIN goals g ON g.id = d.goal_id
		WHERE g.user_id::text = $1 AND d.local_date >= $2::date AND d.local_date < $2::date + 7)::int,
	COALESCE((SELECT ceil(sum(greatest(1, round(t.per_week * least(7, $2::date + 7 - t.started) / 7.0))) / 2)
		FROM (SELECT g.per_week, (g.created_at AT TIME ZONE u.timezone)::date AS started FROM goals g JOIN users u ON u.id = g.user_id
			WHERE g.user_id::text = $1 ORDER BY g.position, g.created_at LIMIT $3) t
		WHERE t.started < $2::date + 7), 1)::int`

// keepWeek writes down that the week of date is kept, once enough is done.
// With undone, one step was just taken back: that takes the week back too, but
// only if this step kept it. A plan that grew since then doesn't count.
func keepWeek(ctx context.Context, tx pgx.Tx, goalID string, date time.Time, undone bool) error {
	var userID string
	if err := tx.QueryRow(ctx, "SELECT user_id::text FROM goals WHERE id::text = $1", goalID).Scan(&userID); err != nil {
		return err
	}
	// Two goals finished at the same moment each have to see the other one.
	if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", userID); err != nil {
		return err
	}
	monday := Monday(date)
	var done, needed int
	if err := tx.QueryRow(ctx, weekSteps, userID, monday, Active).Scan(&done, &needed); err != nil {
		return err
	}
	var err error
	if done >= needed {
		_, err = tx.Exec(ctx, "INSERT INTO kept_weeks (user_id, monday) VALUES ($1::text::uuid, $2) ON CONFLICT DO NOTHING", userID, monday)
	} else if undone && (done == 0 || done+1 >= needed) {
		_, err = tx.Exec(ctx, "DELETE FROM kept_weeks WHERE user_id::text = $1 AND monday = $2", userID, monday)
	}
	return err
}

// Streak returns the streak as it stands today.
func (s *Service) Streak(ctx context.Context, userID string) (Streak, error) {
	today, tz, err := s.today(ctx, userID)
	if err != nil {
		return Streak{}, err
	}
	monday := Monday(today)
	var done, needed int
	if err := s.pool.QueryRow(ctx, weekSteps, userID, monday, Active).Scan(&done, &needed); err != nil {
		return Streak{}, wrap("streak", err)
	}
	rows, err := s.pool.Query(ctx, "SELECT monday FROM kept_weeks WHERE user_id::text = $1", userID)
	if err != nil {
		return Streak{}, wrap("streak", err)
	}
	mondays, err := pgx.CollectRows(rows, pgx.RowTo[time.Time])
	if err != nil {
		return Streak{}, wrap("streak", err)
	}
	var first time.Time // the week of the oldest goal that is still there
	if err := s.pool.QueryRow(ctx, "SELECT COALESCE((min(created_at) AT TIME ZONE $2)::date, $3::date) FROM goals WHERE user_id::text = $1", userID, tz, today).Scan(&first); err != nil {
		return Streak{}, wrap("streak", err)
	}
	return streak(mondays, Monday(first), monday, needed-done), nil
}

func streak(mondays []time.Time, first, monday time.Time, toGo int) Streak {
	kept := map[string]bool{}
	for _, m := range mondays {
		kept[m.Format(time.DateOnly)] = true
		if m.Before(first) {
			first = m
		}
	}
	is := func(m time.Time) bool { return kept[m.Format(time.DateOnly)] }
	st := Streak{Kept: is(monday), Past: []bool{}}
	if st.Kept {
		st.Weeks = 1
	} else {
		st.ToGo = max(1, toGo) // a week is written down when a step is done
	}
	missed := 0
	for m := monday.AddDate(0, 0, -7); !m.Before(first) && missed < 2; m = m.AddDate(0, 0, -7) {
		if is(m) {
			st.Weeks++
			missed = 0
		} else {
			missed++
		}
	}
	for i := 7; i > 0; i-- {
		if m := monday.AddDate(0, 0, -7*i); !m.Before(first) {
			st.Past = append(st.Past, is(m))
		}
	}
	return st
}
