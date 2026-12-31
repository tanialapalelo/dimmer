package goals

import (
	"context"
	"errors"
	"math"
	"time"

	"github.com/jackc/pgx/v5"
)

// CheckIn says where a goal stands today: Value for a goal with a number,
// Feeling (-1 further, 0 the same, 1 closer) for any other.
type CheckIn struct {
	GoalID  string   `json:"goalId"`
	Value   *float64 `json:"value"`
	Feeling *int     `json:"feeling"`
}

// Review looks back on one week, month, quarter or year.
type Review struct {
	From    string       `json:"from"`
	To      string       `json:"to"` // the last day
	Earlier bool         `json:"earlier"`
	Later   bool         `json:"later"` // whether a newer one exists
	Goals   []GoalReview `json:"goals"` // in priority order
	Advice  *Advice      `json:"advice"`
	Notes   []Note       `json:"notes"` // what was written in it, newest first
}

// GoalReview is one goal in a review.
type GoalReview struct {
	GoalID string `json:"goalId"`
	// Verdict is "reached", "closer", "going" (steps, but nothing to measure them by),
	// "still", "onplan" (no step had its date yet), "further" or, without
	// anything to go by, "unknown".
	Verdict string `json:"verdict"`
	// Before and After are 0 to 1 of the way, nil for a goal that can't be measured.
	Before *float64 `json:"before"`
	After  *float64 `json:"after"`
	// Expected is how far an even pace would be by now, nil without a deadline.
	Expected *float64 `json:"expected"`
	Pace     string   `json:"pace"` // "ahead", "on", "behind" or ""
	Value    *float64 `json:"value"`
	Change   *float64 `json:"change"`  // of the value
	Done     int      `json:"done"`    // steps
	Planned  int      `json:"planned"` // steps this period should have had, 0 for a goal that waits its turn
}

// Advice points at a goal that gets less of its plan than one below it.
type Advice struct {
	GoalID  string `json:"goalId"`
	OtherID string `json:"otherId"`
}

// Period returns the first and last day of the week, month, quarter or year around day.
func Period(name string, day time.Time) (from, to time.Time, err error) {
	y, m, _ := day.Date()
	first := func(m time.Month) time.Time { return time.Date(y, m, 1, 0, 0, 0, 0, time.UTC) }
	switch name {
	case "week":
		from = Monday(day)
		return from, from.AddDate(0, 0, 6), nil
	case "month":
		return first(m), first(m+1).AddDate(0, 0, -1), nil
	case "quarter":
		q := (m-1)/3*3 + 1
		return first(q), first(q+3).AddDate(0, 0, -1), nil
	case "year":
		return first(1), first(13).AddDate(0, 0, -1), nil
	}
	return from, to, &InvalidError{"period", "must be week, month, quarter or year"}
}

// stillLastWeek is how many days a look back on last week can wait: until Tuesday.
const stillLastWeek = 2

// CheckIn saves where goals stand on day, which is today when it is empty; a
// second one for the same day replaces the first.
func (s *Service) CheckIn(ctx context.Context, userID, day string, items []CheckIn) error {
	if len(items) == 0 || len(items) > MaxGoals {
		return &InvalidError{"items", "Fill in at least one goal."}
	}
	today, _, err := s.today(ctx, userID)
	if err != nil {
		return err
	}
	date, err := recent(day, today, stillLastWeek)
	if err != nil {
		return err
	}
	return wrap("check in", pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		for _, c := range items {
			var hasNumber bool
			err := tx.QueryRow(ctx, "SELECT target_value IS NOT NULL FROM goals WHERE user_id = $1 AND id = $2 FOR UPDATE", userID, c.GoalID).Scan(&hasNumber)
			if err != nil {
				return missing(err)
			}
			switch {
			case hasNumber && (c.Value == nil || c.Feeling != nil || !validNumber(*c.Value)):
				return &InvalidError{"value", "Fill in a number."}
			case !hasNumber && (c.Value != nil || c.Feeling == nil || *c.Feeling < -1 || *c.Feeling > 1):
				return &InvalidError{"feeling", "Pick closer, the same or further."}
			}
			if _, err := tx.Exec(ctx, `INSERT INTO checkins (goal_id, local_date, value, feeling) VALUES ($1::text::uuid, $2, $3, $4)
				ON CONFLICT (goal_id, local_date) DO UPDATE SET value = excluded.value, feeling = excluded.feeling`, c.GoalID, date, c.Value, c.Feeling); err != nil {
				return err
			}
			// This number is the truth now. What was added before it can still be
			// undone until tomorrow, and must not change it then.
			if _, err := tx.Exec(ctx, "DELETE FROM amounts WHERE goal_id = $1 AND local_date BETWEEN $2 AND $3", c.GoalID, today.AddDate(0, 0, -1), date); err != nil {
				return err
			}
		}
		return nil
	}))
}

type checkRow struct {
	GoalID  string
	Date    time.Time
	Value   *float64
	Feeling *int
}

type doneRow struct {
	GoalID string
	Count  int
}

type pieceDone struct {
	GoalID  string
	On, Due *time.Time
}

// Review compares the start of a period with its end, or with today while it
// still runs. at is a day in the period; empty means today.
func (s *Service) Review(ctx context.Context, userID, period, at string) (Review, error) {
	today, _, err := s.today(ctx, userID)
	if err != nil {
		return Review{}, err
	}
	day := today
	if at != "" {
		if day, err = time.Parse(time.DateOnly, at); err != nil || day.After(today) || day.Year() < 2000 {
			return Review{}, &InvalidError{"at", "must be a day until today, like 2027-01-31"}
		}
	}
	from, to, err := Period(period, day)
	if err != nil {
		return Review{}, err
	}
	until := to
	if today.Before(to) {
		until = today
	}
	list, err := s.List(ctx, userID)
	if err != nil {
		return Review{}, err
	}
	checks, err := collect[checkRow](ctx, s, `SELECT c.goal_id::text, c.local_date, c.value, c.feeling FROM checkins c JOIN goals g ON g.id = c.goal_id
		WHERE g.user_id = $1 AND c.local_date <= $2 ORDER BY c.local_date`, userID, until)
	if err != nil {
		return Review{}, err
	}
	pieces, err := collect[pieceDone](ctx, s, `SELECT p.goal_id::text, p.done_on, p.due FROM pieces p JOIN goals g ON g.id = p.goal_id
		WHERE g.user_id = $1 AND NOT p.heading`, userID)
	if err != nil {
		return Review{}, err
	}
	steps, err := collect[doneRow](ctx, s, `SELECT d.goal_id::text, count(*) FROM done_steps d JOIN goals g ON g.id = d.goal_id
		WHERE g.user_id = $1 AND d.local_date BETWEEN $2 AND $3 GROUP BY d.goal_id`, userID, from, until)
	if err != nil {
		return Review{}, err
	}

	off, err := s.breaks(ctx, userID)
	if err != nil {
		return Review{}, err
	}

	notes, err := s.notes(ctx, userID, from, until)
	if err != nil {
		return Review{}, err
	}

	r := Review{Notes: append([]Note{}, notes...), From: from.Format(time.DateOnly), To: to.Format(time.DateOnly), Later: to.Before(today), Goals: []GoalReview{}}
	share := map[string]float64{} // how much of what was due got done, for goals with days
	for _, g := range list {
		started, err := time.Parse(time.DateOnly, g.Started)
		if err != nil {
			return Review{}, wrap("review", err)
		}
		r.Earlier = r.Earlier || started.Before(from)
		if started.After(until) {
			continue
		}
		var reached time.Time // the zero time is before every period
		if g.Reached != nil {
			if reached, err = time.Parse(time.DateOnly, *g.Reached); err != nil {
				return Review{}, wrap("review", err)
			}
			if reached.Before(from) {
				continue // it was finished before
			}
		}
		gr := measure(g, started, from, until, checks, pieces)
		for _, d := range steps {
			if d.GoalID == g.ID {
				gr.Done = d.Count
			}
		}
		// A running week shows its whole plan; longer periods only what has passed.
		end := until
		if period == "week" {
			end = to
		}
		over := g.Reached != nil && !reached.After(until)
		if over {
			gr.Verdict, gr.Pace, gr.Expected, gr.Before, gr.After = "reached", "", nil, nil, nil
			end = reached
		}
		days := off.workdays(later(from, started), end)
		perWeek := g.days
		if g.Reached != nil {
			perWeek = g.PerWeek // it has no days any more, but it had them then
		}
		switch {
		case g.Kind == Project && g.PerWeek > 0:
			var finished int
			gr.Planned, finished = dated(g.ID, pieces, from, end, until)
			gr.Done = max(gr.Done, finished) // more than one on a day
			if gr.Verdict == "still" && gr.Planned == 0 && onPlan(g.ID, pieces, until) {
				gr.Verdict = "onplan"
			}
		case perWeek > 0 && days > 0:
			gr.Planned = max(1, int(math.Round(float64(perWeek*days)/7)))
		}
		if gr.Planned > 0 {
			// Steps that are planned for later this week are not late.
			due := gr.Planned
			if period == "week" && !to.Before(today) {
				for _, d := range g.Week {
					if !d.Done {
						due--
					}
				}
			}
			share[g.ID] = 1
			if due > 0 && !over {
				share[g.ID] = min(1, float64(gr.Done)/float64(due))
			}
			// What was ticked or added speaks for itself: nobody has to say it again.
			if gr.Verdict == "unknown" && g.Kind != Project && due > 0 && gr.Done == 0 && (period == "week" || days >= 7) {
				gr.Verdict = "still"
			}
			if gr.Verdict == "still" && len(g.Pieces) > 0 && g.Target == nil && due <= 0 {
				gr.Verdict = "unknown" // the week has only just begun
			}
		}
		if gr.Verdict == "unknown" && g.Kind != Project && gr.Done > 0 {
			gr.Verdict = "going"
		}
		if gr.Verdict != "reached" && gr.Done > 0 && len(g.Pieces) > 0 && g.Target == nil && gr.After != nil && *gr.After == *gr.Before {
			gr.Verdict = "going"
		}
		r.Goals = append(r.Goals, gr)
	}
	// Early in a longer period the shares still jump around too much to mean anything.
	if period == "week" || until.Sub(from).Hours()/24 >= 13 {
		r.Advice = advise(r.Goals, share)
	}
	return r, nil
}

// dated counts the steps of a goal that finished between from and until, and
// those that had their date until end. A late one counts where it was finished.
func dated(goalID string, pieces []pieceDone, from, end, until time.Time) (planned, finished int) {
	for _, p := range pieces {
		if p.GoalID != goalID {
			continue
		}
		done := p.On != nil && !p.On.Before(from) && !p.On.After(until)
		if done {
			finished++
		}
		if done || (p.On == nil && p.Due != nil && !p.Due.Before(from) && !p.Due.After(end)) {
			planned++
		}
	}
	return planned, finished
}

// onPlan reports whether a goal waits for a step that has its date after until,
// with none left behind.
func onPlan(goalID string, pieces []pieceDone, until time.Time) bool {
	waits := false
	for _, p := range pieces {
		if p.GoalID != goalID || p.On != nil || p.Due == nil {
			continue
		}
		if !p.Due.After(until) {
			return false
		}
		waits = true
	}
	return waits
}

// measure tells how far a goal came between the day before from and until.
func measure(g Goal, started, from, until time.Time, checks []checkRow, pieces []pieceDone) GoalReview {
	gr := GoalReview{GoalID: g.ID, Verdict: "unknown"}
	known := true // whether the way so far is up to date
	switch {
	case g.Target != nil:
		before, after, fresh := *g.Start, *g.Start, false
		known = false
		for _, c := range checks {
			if c.GoalID != g.ID || c.Value == nil {
				continue
			}
			after = *c.Value
			known = until.Sub(c.Date) <= 14*24*time.Hour // an older number can't tell the pace
			if c.Date.Before(from) {
				before = *c.Value
			} else {
				fresh = true
			}
		}
		way := func(v float64) *float64 { return new((v - *g.Start) / (*g.Target - *g.Start)) }
		gr.Before, gr.After, gr.Value = way(before), way(after), &after
		if fresh {
			gr.Change = new(after - before)
			gr.Verdict = verdict(*gr.After - *gr.Before)
		}
	case g.Kind == Project && len(g.Pieces) > 0:
		total, before, after, late := 0, 0, 0, 0
		for _, p := range pieces {
			if p.GoalID != g.ID {
				continue
			}
			total++
			if p.On != nil && p.On.Before(from) {
				before++
			}
			if p.On != nil && !p.On.After(until) {
				after++
			}
			if p.On == nil && p.Due != nil && p.Due.Before(until) {
				late++
			}
		}
		if total == 0 {
			return gr // the pieces were just removed
		}
		gr.Before, gr.After = new(float64(before)/float64(total)), new(float64(after)/float64(total))
		gr.Verdict = verdict(float64(after - before))
		// Every step has its own date, so the plan is behind only when one passed.
		if g.Deadline != nil {
			gr.Expected, gr.Pace = new(float64(after+late)/float64(total)), "on"
			if late > 0 {
				gr.Pace = "behind"
			}
		}
		return gr
	default:
		all := 0
		for _, c := range checks {
			if c.GoalID == g.ID && c.Feeling != nil && !c.Date.Before(from) {
				all += *c.Feeling
				gr.Verdict = verdict(float64(all))
			}
		}
	}
	if g.Deadline == nil || gr.After == nil || !known {
		return gr
	}
	deadline, err := time.Parse(time.DateOnly, *g.Deadline)
	if err != nil {
		return gr
	}
	expected := 1.0
	if deadline.After(started) {
		expected = min(1, until.Sub(started).Hours()/deadline.Sub(started).Hours())
	}
	gr.Expected = &expected
	switch ahead := *gr.After - expected; {
	case *gr.After >= 1 || (ahead >= -0.05 && ahead <= 0.05):
		gr.Pace = "on"
	case ahead > 0:
		gr.Pace = "ahead"
	default:
		gr.Pace = "behind"
	}
	return gr
}

func verdict(change float64) string {
	switch {
	case change > 0:
		return "closer"
	case change < 0:
		return "further"
	}
	return "still"
}

// advise finds the highest goal that got clearly less of its own plan than one below it.
func advise(list []GoalReview, share map[string]float64) *Advice {
	for i, g := range list {
		for _, below := range list[i+1:] {
			if below.Done > 0 && below.Planned > 0 && g.Planned > 1 && share[below.GoalID]-share[g.GoalID] >= 0.3 {
				return &Advice{GoalID: g.GoalID, OtherID: below.GoalID}
			}
		}
	}
	return nil
}

func later(a, b time.Time) time.Time {
	if a.After(b) {
		return a
	}
	return b
}

func missing(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	return err
}

func collect[T any](ctx context.Context, s *Service, sql string, args ...any) ([]T, error) {
	rows, err := s.pool.Query(ctx, sql, args...)
	if err != nil {
		return nil, wrap("review", err)
	}
	list, err := pgx.CollectRows(rows, pgx.RowToStructByPos[T])
	return list, wrap("review", err)
}
