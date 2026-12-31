package goals

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
)

// A step without a deadline to spread towards comes a week after the one before it.
const everyWeek = 7

// openStep is a step that isn't done, as spreading sees it.
type openStep struct {
	id  string
	due *time.Time
	own bool
}

// spreadDates gives every step that has no date of the person's own one, evenly
// until the deadline. Dates people chose stay, and the others go around them.
// lastDone is when the latest step was finished; without one the first step
// comes at the start. full tells which days have no room. The app shows the
// same dates before a goal is saved (web/src/lib/spread.ts), and both are
// tested with testdata/spread.json.
func spreadDates(steps []openStep, start, today time.Time, lastDone, deadline *time.Time, full func(time.Time) bool) []*time.Time {
	result := make([]*time.Time, len(steps))
	added := map[time.Time]int{}
	from := lastDone // the day after which the next ones come; nil means on the first day itself
	least := today   // nothing goes before what comes before it
	for i := 0; i < len(steps); {
		if steps[i].own {
			if steps[i].due != nil {
				from = steps[i].due
				least = later(least, *from)
			}
			result[i] = steps[i].due
			i++
			continue
		}
		var run []int // the steps until the next date someone chose
		var end *time.Time
		for ; i < len(steps); i++ {
			if !steps[i].own {
				run = append(run, i)
			} else if steps[i].due != nil {
				end = steps[i].due
				break
			}
		}
		for k, day := range evenly(len(run), from, later(start, today), today, end, deadline) {
			limit := deadline
			if end != nil {
				limit = end
			}
			day = roomNear(day, least, limit, func(d time.Time) bool { return full(d) || added[d] >= MaxADay })
			added[day]++
			least = later(least, day)
			result[run[k]] = &day
		}
	}
	return result
}

// evenly returns n days between two dates. An end that someone chose for the
// next step is not used itself; a deadline is.
func evenly(n int, from *time.Time, first, today time.Time, end, deadline *time.Time) []time.Time {
	last, gaps := deadline, n
	if end != nil {
		last, gaps = end, n+1
	}
	base, skip := first, 1 // with from, the first one comes a gap after it
	if from != nil {
		base = *from
		if last == nil || last.Before(later(base, today)) {
			base = later(base, today)
		} else if base.AddDate(0, 0, part(days(base, *last), 1, gaps)).Before(today) {
			from, base = nil, today // that day passed, so start again from today
		}
	}
	if from == nil {
		skip = 0
		if n > 1 || end != nil {
			gaps--
		}
		if n == 1 && end == nil && last != nil && !last.Before(base) {
			skip = 1 // a single step comes at the end
		}
	}
	result := make([]time.Time, n)
	for i := range result {
		switch {
		case last == nil || (end == nil && last.Before(base)):
			result[i] = base.AddDate(0, 0, everyWeek*(i+skip))
		case last.Before(base):
			result[i] = later(*last, today)
		default:
			result[i] = base.AddDate(0, 0, part(days(base, *last), i+skip, gaps))
		}
	}
	return result
}

// part is n/of of total, rounded.
func part(total, n, of int) int { return (2*total*n + of) / (2 * of) }

func days(from, to time.Time) int { return int(to.Sub(from).Hours() / 24) }

// roomNear finds the nearest day that isn't full: later first, and never before
// least. It only goes past the limit when there is no room before it, like in a
// break.
func roomNear(day, least time.Time, limit *time.Time, full func(time.Time) bool) time.Time {
	day = later(day, least)
	for _, last := range []*time.Time{limit, nil} {
		for away := range 120 {
			for _, by := range []int{away, -away} {
				d := day.AddDate(0, 0, by)
				if !d.Before(least) && (by <= 0 || last == nil || !d.After(*last)) && !full(d) {
					return d
				}
			}
		}
	}
	return day
}

// spread chooses the dates again of a goal's steps that Dimmer may choose.
// Call it after anything about them changed. day may be earlier than today, for
// a step that was ticked or put off later, but no step gets a date that is over.
func (s *Service) spread(ctx context.Context, tx pgx.Tx, goalID string, day time.Time) error {
	var userID, tz string
	var started time.Time
	var deadline, lastDone *time.Time
	err := tx.QueryRow(ctx, `SELECT g.user_id::text, u.timezone, (g.created_at AT TIME ZONE u.timezone)::date, g.deadline,
			(SELECT max(done_on) FROM pieces p WHERE p.goal_id = g.id)
		FROM goals g JOIN users u ON u.id = g.user_id WHERE g.id = $1 AND g.kind = 'project'`, goalID).Scan(&userID, &tz, &started, &deadline, &lastDone)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil // another kind has no dates
		}
		return err
	}
	loc, err := time.LoadLocation(tz)
	if err != nil {
		return err
	}
	today := later(day, LocalDate(s.now().In(loc)))
	rows, err := tx.Query(ctx, "SELECT id::text, due, due_own FROM pieces WHERE goal_id = $1 AND NOT heading AND done_on IS NULL ORDER BY position", goalID)
	if err != nil {
		return err
	}
	steps, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (openStep, error) {
		var o openStep
		err := row.Scan(&o.id, &o.due, &o.own)
		return o, err
	})
	if err != nil {
		return err
	}
	rows, err = tx.Query(ctx, `SELECT p.due FROM pieces p JOIN goals g ON g.id = p.goal_id
		WHERE g.user_id = $1 AND g.id <> $2 AND g.kind = 'project' AND g.per_week > 0 AND g.reached_on IS NULL AND p.done_on IS NULL AND NOT p.due_own AND p.due >= $3`, userID, goalID, today)
	if err != nil {
		return err
	}
	others, err := pgx.CollectRows(rows, pgx.RowTo[time.Time])
	if err != nil {
		return err
	}
	rows, err = tx.Query(ctx, "SELECT first_day, last_day FROM breaks WHERE user_id = $1", userID)
	if err != nil {
		return err
	}
	off, err := pgx.CollectRows(rows, pgx.RowToStructByPos[timeOff])
	if err != nil {
		return err
	}
	count := map[time.Time]int{}
	for _, d := range others {
		count[d]++
	}
	dates := spreadDates(steps, started, today, lastDone, deadline, func(d time.Time) bool { return breaks(off).on(d) || count[d] >= MaxADay })
	for i, st := range steps {
		if st.own || (st.due != nil && st.due.Equal(*dates[i])) {
			continue
		}
		if _, err := tx.Exec(ctx, "UPDATE pieces SET due = $2 WHERE id = $1", st.id, dates[i]); err != nil {
			return err
		}
	}
	return nil
}

// DateSteps gives a date to steps from before they had one. The server calls it when it starts.
func (s *Service) DateSteps(ctx context.Context) error {
	type undated struct{ UserID, GoalID string }
	list, err := collect[undated](ctx, s, `SELECT g.user_id::text, g.id::text FROM goals g WHERE g.kind = 'project' AND EXISTS
		(SELECT 1 FROM pieces p WHERE p.goal_id = g.id AND NOT p.heading AND p.done_on IS NULL AND p.due IS NULL AND NOT p.due_own) ORDER BY g.user_id, g.position`)
	if err != nil {
		return err
	}
	for _, g := range list {
		today, _, err := s.today(ctx, g.UserID)
		if err != nil {
			return err
		}
		if err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error { return s.spread(ctx, tx, g.GoalID, today) }); err != nil {
			return wrap("date steps", err)
		}
	}
	return nil
}

// DateStep puts one step on a day the person chose, or on none. Without own
// Dimmer chooses again.
func (s *Service) DateStep(ctx context.Context, userID, pieceID string, date *string, own bool) error {
	today, _, err := s.today(ctx, userID)
	if err != nil {
		return err
	}
	if !own {
		date = nil
	}
	if date != nil {
		if _, err := ahead(*date, today, 0); err != nil {
			return err
		}
	}
	return wrap("date step", pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		goalID, err := lockPiece(ctx, tx, userID, pieceID)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, "UPDATE pieces SET due = $2::text::date, due_own = $3 WHERE id = $1", pieceID, date, own); err != nil {
			return err
		}
		if err := s.spread(ctx, tx, goalID, today); err != nil {
			return err
		}
		return weighWeek(ctx, tx, userID, today, false)
	}))
}

// ahead reads a day to move something to: at least from days after today.
func ahead(day string, today time.Time, from int) (time.Time, error) {
	d, err := time.Parse(time.DateOnly, day)
	if err != nil || d.Before(today.AddDate(0, 0, from)) || d.After(today.AddDate(5, 0, 0)) {
		return d, &InvalidError{"date", "Pick a day that is still to come."}
	}
	return d, nil
}

func validDate(text string) bool {
	d, err := time.Parse(time.DateOnly, text)
	return err == nil && d.Year() >= 2000 && d.Year() <= 2100
}

// Move puts today's step of a goal on another day. For a goal with steps that
// is the date of the step itself, which may also move to today.
func (s *Service) Move(ctx context.Context, userID, goalID, to string) error {
	today, _, err := s.today(ctx, userID)
	if err != nil {
		return err
	}
	date, err := ahead(to, today, 0)
	if err != nil {
		return err
	}
	return wrap("move", pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if err := lockGoal(ctx, tx, userID, goalID); err != nil {
			return err
		}
		if err := s.move(ctx, tx, goalID, today, today, &date); err != nil {
			return err
		}
		return weighWeek(ctx, tx, userID, today, false)
	}))
}

// PutOff takes a goal's step off a day inside tx, and lets Dimmer find another.
// day is before today when an old notification is answered.
// The caller has checked whose goal it is.
func (s *Service) PutOff(ctx context.Context, tx pgx.Tx, goalID string, day, today time.Time) error {
	return s.move(ctx, tx, goalID, day, today, nil)
}

func (s *Service) move(ctx context.Context, tx pgx.Tx, goalID string, day, today time.Time, to *time.Time) error {
	var kind string
	if err := tx.QueryRow(ctx, "SELECT kind FROM goals WHERE id = $1", goalID).Scan(&kind); err != nil {
		return missing(err)
	}
	if kind == Project {
		if to == nil {
			to = new(later(day.AddDate(0, 0, 1), today))
		}
		// The same step as next chooses.
		if _, err := tx.Exec(ctx, `UPDATE pieces SET due = $2, due_own = true WHERE id = (SELECT id FROM pieces
			WHERE goal_id = $1 AND NOT heading AND done_on IS NULL ORDER BY (due <= $3) IS TRUE DESC, CASE WHEN due <= $3 THEN due END, position LIMIT 1)`, goalID, to, day); err != nil {
			return err
		}
		return s.spread(ctx, tx, goalID, day)
	}
	if to != nil && to.Equal(day) {
		return &InvalidError{"date", "Pick a day that is still to come."}
	}
	if to != nil {
		// It was taken off that day before, and comes back to it now.
		if _, err := tx.Exec(ctx, "DELETE FROM skips WHERE goal_id = $1 AND local_date = $2", goalID, to); err != nil {
			return err
		}
	}
	_, err := tx.Exec(ctx, `INSERT INTO skips (goal_id, local_date, moved_to) VALUES ($1, $2, $3)
		ON CONFLICT (goal_id, local_date) DO UPDATE SET moved_to = excluded.moved_to`, goalID, day, to)
	return err
}
