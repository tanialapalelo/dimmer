package goals

import (
	"slices"
	"time"
)

// Day is one day of a goal's week.
type Day struct {
	Date string `json:"date"`           // "2027-01-05"
	Done bool   `json:"done"`           // false means planned
	Step string `json:"step,omitempty"` // the step that is planned, for a goal with steps
}

// MaxADay is how many steps Dimmer plans on one day. More than that is a list
// nobody finishes; the goals at the top come first. Days that people choose
// themselves don't count.
const MaxADay = 3

// week is what planning needs to know about one goal.
type week struct {
	perWeek int       // for Dimmer to choose; 0 when the goal rests, or has days or dates of its own
	started time.Time // the first day the goal existed
	done    []time.Time
	skipped []time.Time // taken off that day
	own     []int       // days of the week the person chose, 0 = Monday
	moves   []move      // of the skipped ones, where they went
	steps   []Piece     // the open steps of a goal with steps; those with a date are on that day
}

// move is a step that the person put on another day.
type move struct{ from, to time.Time }

// Monday returns the first day of the week that day is in.
func Monday(day time.Time) time.Time {
	return day.AddDate(0, 0, -((int(day.Weekday()) + 6) % 7))
}

// allot tells how many days a week each goal gets: what it asks for, until the
// week is full. Goals at the top go first, but every goal that doesn't rest
// keeps at least one day.
func allot(list []week) []int {
	room, waiting := 7*MaxADay, 0
	for _, w := range list {
		if w.perWeek > 0 {
			waiting++
		}
	}
	days := make([]int, len(list))
	for i, w := range list {
		if w.perWeek > 0 {
			waiting--
			days[i] = max(0, min(w.perWeek, room-waiting))
			room -= days[i]
		}
	}
	return days
}

// plan spreads the steps of one week over its days. list is in priority order.
// Steps with a date and days that people chose are where they are. The other
// goals have usual days, evenly apart and on the emptiest days left by the
// goals above them; a goal that rests has none. Of those, a step that was
// missed or put off moves to the emptiest day that is still to come; when the
// week has no room left it is simply gone, and next week starts fresh. Days off
// get nothing, and Dimmer never plans more than MaxADay on a day.
func plan(list []week, today time.Time, off breaks) [][]Day {
	monday := Monday(today)
	planned := make([][]time.Time, len(list))
	missing := make([]int, len(list))
	perWeek := allot(list)
	usual, busy, spent := [7]int{}, [7]int{}, [7]int{}
	index := func(day time.Time) int { return int(day.Sub(monday).Hours() / 24) }
	open := func(day time.Time) bool { return !day.Before(today) && inWeek(day, monday) && !off.on(day) }

	for i, w := range list {
		for _, p := range w.steps {
			if p.due != nil && open(*p.due) && !slices.ContainsFunc(planned[i], p.due.Equal) {
				planned[i] = append(planned[i], *p.due)
				if !p.Own {
					busy[index(*p.due)]++
				}
			}
		}
		for _, m := range w.moves {
			if open(m.to) && w.free(m.to) && !slices.ContainsFunc(planned[i], m.to.Equal) {
				planned[i] = append(planned[i], m.to)
			}
		}
		for _, d := range w.own {
			day := monday.AddDate(0, 0, d)
			if open(day) && w.free(day) && !slices.ContainsFunc(planned[i], day.Equal) {
				planned[i] = append(planned[i], day)
			}
		}
	}
	for i, w := range list {
		if w.own == nil && w.steps == nil {
			for _, day := range w.done {
				spent[index(day)]++
			}
			for _, day := range w.skipped {
				if !slices.ContainsFunc(w.done, day.Equal) {
					spent[index(day)]++
				}
			}
		}
		if perWeek[i] == 0 {
			continue
		}
		target := 0
		var ahead []time.Time
		for _, d := range usualDays(perWeek[i], &usual) {
			day := monday.AddDate(0, 0, d)
			if off.on(day) {
				continue
			}
			if !day.Before(w.started) {
				target++
			}
			if open(day) && w.free(day) && busy[d] < MaxADay && !slices.ContainsFunc(planned[i], day.Equal) {
				ahead = append(ahead, day)
			}
		}
		target = max(1, target)
		for _, m := range w.moves { // to or from another week
			if !inWeek(m.to, monday) {
				target--
			} else if !inWeek(m.from, monday) {
				target++
			}
		}
		left := max(0, target-len(w.done)-len(planned[i]))
		ahead = ahead[:min(len(ahead), left)]
		planned[i] = append(planned[i], ahead...)
		missing[i] = left - len(ahead)
		for _, day := range ahead {
			busy[index(day)]++
		}
	}
	result := make([][]Day, len(list))
	for i, w := range list {
		for ; missing[i] > 0; missing[i]-- {
			best := -1
			for d := range busy {
				day := monday.AddDate(0, 0, d)
				// Steps that were finished or put off still take their place, so
				// answering one never brings another into the same day.
				if !open(day) || busy[d]+spent[d] >= MaxADay { //nolint:gosec // G602: d is a day of the week
					continue
				}
				if w.free(day) && !slices.ContainsFunc(planned[i], day.Equal) && (best < 0 || busy[d]+spent[d] < busy[best]+spent[best]) { //nolint:gosec // G602: best is a day of the week by now
					best = d
				}
			}
			if best < 0 {
				break
			}
			planned[i] = append(planned[i], monday.AddDate(0, 0, best))
			busy[best]++ //nolint:gosec // G602: same
		}
		result[i] = []Day{}
		for d := range 7 {
			day := monday.AddDate(0, 0, d)
			done := slices.ContainsFunc(w.done, day.Equal)
			if !done && !slices.ContainsFunc(planned[i], day.Equal) {
				continue
			}
			one := Day{Date: day.Format(time.DateOnly), Done: done}
			if j := slices.IndexFunc(w.steps, func(p Piece) bool { return p.due != nil && p.due.Equal(day) }); j >= 0 {
				one.Step = w.steps[j].Title
			}
			result[i] = append(result[i], one)
		}
	}
	return result
}

// inWeek reports whether day is in the week that starts on monday.
func inWeek(day, monday time.Time) bool {
	return !day.Before(monday) && day.Before(monday.AddDate(0, 0, 7))
}

// choices are the days of the week each goal usually has, 1 = Monday, chosen
// by the person or by Dimmer.
func choices(list []week) [][]int {
	busy := [7]int{}
	result := make([][]int, len(list))
	for i, n := range allot(list) {
		result[i] = []int{}
		days := list[i].own
		if n > 0 {
			days = usualDays(n, &busy)
		}
		for _, d := range days {
			result[i] = append(result[i], d+1)
		}
	}
	return result
}

func (w week) free(day time.Time) bool {
	return !day.Before(w.started) && !slices.ContainsFunc(w.done, day.Equal) && !slices.ContainsFunc(w.skipped, day.Equal)
}

// usualDays picks up to n days of the week, 0 = Monday, and adds them to busy.
// A day that is full is swapped for the emptiest other one, if there is any.
func usualDays(n int, busy *[7]int) []int {
	var best []int
	bestLoad := 0
	for first := range 7 {
		days, load := make([]int, n), 0
		for k := range n {
			days[k] = (first + k*7/n) % 7
			load += busy[days[k]] * busy[days[k]] // two on one day are worse than one on two days
		}
		if best == nil || load < bestLoad {
			best, bestLoad = days, load
		}
	}
	days := make([]int, 0, n)
	full := 0
	for _, d := range best {
		if busy[d] >= MaxADay {
			full++
			continue
		}
		days = append(days, d)
	}
	for ; full > 0; full-- {
		other := -1
		for d := range busy {
			if busy[d] < MaxADay && !slices.Contains(days, d) && (other < 0 || busy[d] < busy[other]) { //nolint:gosec // G602: other is a day of the week by now
				other = d
			}
		}
		if other < 0 {
			break
		}
		days = append(days, other)
	}
	for _, d := range days {
		busy[d]++
	}
	slices.Sort(days)
	return days
}
