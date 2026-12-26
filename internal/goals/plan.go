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

// plan spreads the steps of one week over its days. list is in priority order,
// and only the first Active goals get days. Each goal has usual days, evenly
// apart and on the emptiest days left by the goals above it. A step that was
// missed or put off moves to the emptiest day that is still to come; when the
// week has no room left it is simply gone, and next week starts fresh.
func plan(list []week, today time.Time) [][]Day {
	monday := Monday(today)
	planned := make([][]time.Time, len(list))
	missing := make([]int, len(list))
	usual, busy := [7]int{}, [7]int{}
	index := func(day time.Time) int { return int(day.Sub(monday).Hours() / 24) }

	for i, w := range list[:min(len(list), Active)] {
		target := 0
		var ahead []time.Time
		for _, d := range usualDays(w.perWeek, &usual) {
			day := monday.AddDate(0, 0, d)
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
				if d < index(today) {
					continue
				}
				day := monday.AddDate(0, 0, d)
				if w.free(day) && !slices.ContainsFunc(planned[i], day.Equal) && (best < 0 || busy[d] < busy[best]) { //nolint:gosec // G602: best is a day of the week by now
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

// usualDays picks n days of the week, 0 = Monday, and adds them to busy.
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
	for _, d := range best {
		busy[d]++
	}
	slices.Sort(best)
	return best
}
