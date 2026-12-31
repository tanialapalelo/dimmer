package goals

import (
	"context"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
)

// Streak counts weeks, not days: resting is part of the plan. A week is kept
// once half of its plan is done, on any energy. One quiet week is forgiven, the
// next one only after three kept weeks. A week with days off, or one in which
// nothing was planned, never breaks it.
type Streak struct {
	Weeks int      `json:"weeks"`
	Kept  bool     `json:"kept"` // this week
	ToGo  int      `json:"toGo"` // steps that still keep this week
	Past  []string `json:"past"` // up to seven weeks before this one, oldest first: "kept", "quiet" or "off"
}

// keptAgain is how many weeks have to be kept before another quiet one is forgiven.
const keptAgain = 3

// weekSteps counts the steps of user $1 in the week from Monday $2, and how many
// keep it. Its plan leaves out days off, and has at most $3 steps a day. A goal
// with steps asks for those that have their date in this week.
const weekSteps = `WITH days AS (SELECT day::date FROM generate_series($2::date, $2::date + 6, interval '1 day') day
		WHERE NOT EXISTS (SELECT 1 FROM breaks b WHERE b.user_id = $1 AND day::date BETWEEN b.first_day AND b.last_day))
	SELECT
	(SELECT count(*) FROM done_steps d JOIN goals g ON g.id = d.goal_id
		WHERE g.user_id = $1 AND d.local_date >= $2::date AND d.local_date < $2::date + 7)::int,
	greatest(1, (SELECT ceil(least(COALESCE(sum(greatest(1, round(t.per_week * t.days / 7.0))), 0) + (SELECT count(DISTINCT (p.goal_id, p.due))
				FROM pieces p JOIN goals g ON g.id = p.goal_id
				WHERE g.user_id = $1 AND g.kind = 'project' AND g.per_week > 0 AND g.reached_on IS NULL AND p.due IN (SELECT day FROM days)), $3::int * (SELECT count(*) FROM days)) / 2.0)
		FROM (SELECT g.per_week, (SELECT count(*) FROM days WHERE day >= (g.created_at AT TIME ZONE u.timezone)::date) AS days
			FROM goals g JOIN users u ON u.id = g.user_id
			WHERE g.user_id = $1 AND g.kind <> 'project' AND g.per_week > 0 AND g.reached_on IS NULL) t
		WHERE t.days > 0))::int`

// keepWeek writes down that the week of date is kept, once enough is done.
// With undone, one step was just taken back: that takes the week back too, but
// only if this step kept it. A plan that grew since then doesn't count.
func keepWeek(ctx context.Context, tx pgx.Tx, goalID string, date time.Time, undone bool) error {
	var userID string
	if err := tx.QueryRow(ctx, "SELECT user_id::text FROM goals WHERE id = $1", goalID).Scan(&userID); err != nil {
		return err
	}
	return weighWeek(ctx, tx, userID, date, undone)
}

// weighWeek is keepWeek for changes that aren't about one step: a break or a
// reached goal makes the plan smaller, and what was done may be enough by now.
func weighWeek(ctx context.Context, tx pgx.Tx, userID string, date time.Time, undone bool) error {
	// Two goals finished at the same moment each have to see the other one.
	if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", userID); err != nil {
		return err
	}
	monday := Monday(date)
	var done, needed int
	if err := tx.QueryRow(ctx, weekSteps, userID, monday, MaxADay).Scan(&done, &needed); err != nil {
		return err
	}
	var err error
	if done >= needed {
		_, err = tx.Exec(ctx, "INSERT INTO kept_weeks (user_id, monday) VALUES ($1::text::uuid, $2) ON CONFLICT DO NOTHING", userID, monday)
	} else if undone && (done == 0 || done+1 >= needed) {
		_, err = tx.Exec(ctx, "DELETE FROM kept_weeks WHERE user_id = $1 AND monday = $2", userID, monday)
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
	if err := s.pool.QueryRow(ctx, weekSteps, userID, monday, MaxADay).Scan(&done, &needed); err != nil {
		return Streak{}, wrap("streak", err)
	}
	rows, err := s.pool.Query(ctx, "SELECT monday FROM kept_weeks WHERE user_id = $1", userID)
	if err != nil {
		return Streak{}, wrap("streak", err)
	}
	mondays, err := pgx.CollectRows(rows, pgx.RowTo[time.Time])
	if err != nil {
		return Streak{}, wrap("streak", err)
	}
	var first time.Time // the week of the oldest goal that is still there
	if err := s.pool.QueryRow(ctx, "SELECT COALESCE((min(created_at) AT TIME ZONE $2)::date, $3::date) FROM goals WHERE user_id = $1", userID, tz, today).Scan(&first); err != nil {
		return Streak{}, wrap("streak", err)
	}
	off, err := s.breaks(ctx, userID)
	if err != nil {
		return Streak{}, err
	}
	free, err := s.freeWeeks(ctx, userID, tz, Monday(first), monday)
	if err != nil {
		return Streak{}, err
	}
	return streak(mondays, Monday(first), monday, needed-done, off, free), nil
}

// freeWeeks are the weeks without a plan of someone whose goals have steps with
// dates further apart. Nothing was asked, so such a week breaks nothing.
func (s *Service) freeWeeks(ctx context.Context, userID, tz string, first, last time.Time) ([]time.Time, error) {
	rows, err := s.pool.Query(ctx, `SELECT w::date FROM generate_series($2::date, $3::date, interval '7 days') w
		WHERE EXISTS (SELECT 1 FROM goals g WHERE g.user_id = $1 AND g.kind = 'project')
		AND NOT EXISTS (SELECT 1 FROM goals g WHERE g.user_id = $1 AND g.kind <> 'project' AND g.per_week > 0
			AND (g.created_at AT TIME ZONE $4)::date < w::date + 7 AND (g.reached_on IS NULL OR g.reached_on >= w::date))
		AND NOT EXISTS (SELECT 1 FROM pieces p JOIN goals g ON g.id = p.goal_id
			WHERE g.user_id = $1 AND g.kind = 'project' AND g.per_week > 0 AND p.due >= w::date AND p.due < w::date + 7)`, userID, first, last, tz)
	if err != nil {
		return nil, wrap("free weeks", err)
	}
	free, err := pgx.CollectRows(rows, pgx.RowTo[time.Time])
	return free, wrap("free weeks", err)
}

func streak(mondays []time.Time, first, monday time.Time, toGo int, off breaks, free []time.Time) Streak {
	kept := map[string]bool{}
	for _, m := range mondays {
		kept[m.Format(time.DateOnly)] = true
		if m.Before(first) {
			first = m
		}
	}
	is := func(m time.Time) string {
		switch {
		case kept[m.Format(time.DateOnly)]:
			return "kept"
		case off.workdays(m, m.AddDate(0, 0, 6)) < 7 || slices.ContainsFunc(free, m.Equal):
			return "off"
		}
		return "quiet"
	}
	st := Streak{Kept: is(monday) == "kept", Past: []string{}}
	since := keptAgain // weeks kept since the last quiet one that was forgiven
	for m := first; m.Before(monday); m = m.AddDate(0, 0, 7) {
		week := is(m)
		switch {
		case week == "kept":
			st.Weeks++
			since++
		case week == "quiet" && st.Weeks > 0 && since >= keptAgain:
			since = 0
		case week == "quiet":
			st.Weeks, since = 0, keptAgain
		}
		if !m.Before(monday.AddDate(0, 0, -7*7)) {
			st.Past = append(st.Past, week)
		}
	}
	if st.Kept {
		st.Weeks++
	} else {
		st.ToGo = max(1, toGo) // a week is written down when a step is done
	}
	return st
}
