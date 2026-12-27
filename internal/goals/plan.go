package goals

import (
	"slices"
	"time"
)

// Day is one day of a goal's week.
type Day struct {
	Date string `json:"date"` // "2027-01-05"
	Done bool   `json:"done"` // false means planned
}

// MaxADay is how many steps one day asks for. More than that is a list nobody
// finishes; the goals at the top come first.
const MaxADay = 3

// week is what planning needs to know about one goal.
type week struct {
	perWeek       int
	started       time.Time // the first day the goal existed
	done, skipped []time.Time
}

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
// Each goal has usual days, evenly apart and on the emptiest days left by the
// goals above it; a goal that rests has none. A step that was
// missed or put off moves to the emptiest day that is still to come; when the
// week has no room left it is simply gone, and next week starts fresh. Days off
// get nothing, and no day gets more than MaxADay.
func plan(list []week, today time.Time, off breaks) [][]Day {
	monday := Monday(today)
	planned := make([][]time.Time, len(list))
	missing := make([]int, len(list))
	perWeek := allot(list)
	usual, busy, spent := [7]int{}, [7]int{}, [7]int{}
	index := func(day time.Time) int { return int(day.Sub(monday).Hours() / 24) }

	for i, w := range list {
		for _, day := range w.done {
			spent[index(day)]++
		}
		for _, day := range w.skipped {
			if !slices.ContainsFunc(w.done, day.Equal) {
				spent[index(day)]++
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
			if !day.Before(today) && w.free(day) {
				ahead = append(ahead, day)
			}
		}
		left := max(0, max(1, target)-len(w.done))
		planned[i] = ahead[:min(len(ahead), left)]
		missing[i] = left - len(planned[i])
		for _, day := range planned[i] {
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
				if d < index(today) || off.on(day) || busy[d]+spent[d] >= MaxADay { //nolint:gosec // G602: d is a day of the week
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
			if done || slices.ContainsFunc(planned[i], day.Equal) {
				result[i] = append(result[i], Day{Date: day.Format(time.DateOnly), Done: done})
			}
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
