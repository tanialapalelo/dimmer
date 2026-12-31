package goals

import (
	"slices"
	"testing"
	"time"
)

// 4 January 2027 is a Monday.
func jan(day int) time.Time { return time.Date(2027, 1, day, 0, 0, 0, 0, time.UTC) }

func planOf(t *testing.T, today int, list ...week) [][]int {
	t.Helper()
	var out [][]int
	for _, days := range plan(list, jan(today), nil) {
		row := []int{}
		for _, d := range days {
			date, err := time.Parse(time.DateOnly, d.Date)
			if err != nil {
				t.Fatal(err)
			}
			if !d.Done {
				row = append(row, date.Day())
			}
		}
		out = append(out, row)
	}
	return out
}

func TestPlan(t *testing.T) {
	old := jan(1)
	for name, c := range map[string]struct {
		today int
		list  []week
		want  [][]int
	}{
		"days are apart, and goals keep out of each other's way": {4, []week{{perWeek: 3, started: old}, {perWeek: 2, started: old}}, [][]int{{4, 6, 8}, {7, 10}}},
		"every goal gets days":                      {4, []week{{perWeek: 1, started: old}, {perWeek: 1, started: old}, {perWeek: 1, started: old}, {perWeek: 2, started: old}}, [][]int{{4}, {5}, {6}, {7, 10}}},
		"a goal that rests gets none":               {4, []week{{perWeek: 0, started: old}, {perWeek: 1, started: old}}, [][]int{{}, {4}}},
		"nothing before the goal existed":           {10, []week{{perWeek: 3, started: jan(11)}}, [][]int{{}}},
		"every day":                                 {4, []week{{perWeek: 7, started: old}}, [][]int{{4, 5, 6, 7, 8, 9, 10}}},
		"not today moves to a free day":             {4, []week{{perWeek: 3, started: old, skipped: []time.Time{jan(4)}}}, [][]int{{5, 6, 8}}},
		"a missed step moves too":                   {5, []week{{perWeek: 3, started: old}}, [][]int{{5, 6, 8}}},
		"an extra step frees the last day":          {5, []week{{perWeek: 3, started: old, done: []time.Time{jan(4), jan(5)}}}, [][]int{{6}}},
		"finished for the week":                     {7, []week{{perWeek: 2, started: old, done: []time.Time{jan(4), jan(5)}}}, [][]int{{}}},
		"no room left is no problem":                {10, []week{{perWeek: 3, started: old, skipped: []time.Time{jan(10)}}}, [][]int{{}}},
		"a goal made on Saturday has a light start": {9, []week{{perWeek: 3, started: jan(9)}}, [][]int{{9}}},
		"no goals":                           {4, nil, nil},
		"chosen days stay":                   {5, []week{{own: []int{0, 2, 4}}, {perWeek: 2, started: old}}, [][]int{{6, 8}, {5, 7}}},
		"chosen days don't fill a day":       {4, []week{{own: []int{0}}, {own: []int{0}}, {own: []int{0}}, {perWeek: 1, started: old}}, [][]int{{4}, {4}, {4}, {4}}},
		"a chosen day moves only when asked": {4, []week{{own: []int{0, 2}, skipped: []time.Time{jan(4)}, moves: []move{{jan(4), jan(5)}}}}, [][]int{{5, 6}}},
		"moved to another day":               {4, []week{{perWeek: 1, started: old, skipped: []time.Time{jan(4)}, moves: []move{{jan(4), jan(9)}}}}, [][]int{{9}}},
		"moved to next week":                 {4, []week{{perWeek: 2, started: old, skipped: []time.Time{jan(4)}, moves: []move{{jan(4), jan(12)}}}}, [][]int{{7}}},
		"moved here from last week":          {4, []week{{perWeek: 1, started: old, moves: []move{{jan(2), jan(9)}}}}, [][]int{{4, 9}}},
		"steps are on their dates":           {5, []week{{steps: []Piece{{due: new(jan(4))}, {due: new(jan(6))}, {due: new(jan(6))}, {}, {due: new(jan(12))}}}}, [][]int{{6}}},
		"others go around three dated steps": {5, []week{{perWeek: 1, started: old}, {steps: []Piece{{due: new(jan(5))}}}, {steps: []Piece{{due: new(jan(5))}}}, {steps: []Piece{{due: new(jan(5))}}}}, [][]int{{6}, {5}, {5}, {5}}},
	} {
		if got := planOf(t, c.today, c.list...); !slices.EqualFunc(got, c.want, slices.Equal) {
			t.Errorf("%s: got %v, want %v", name, got, c.want)
		}
	}
}

func TestPlanNeverChangesTheDaysAheadByItself(t *testing.T) {
	done := []time.Time{}
	for day := 4; day <= 10; day++ {
		got := planOf(t, day, week{perWeek: 3, started: jan(1), done: done})[0]
		want := []int{}
		for _, d := range []int{4, 6, 8} {
			if d >= day {
				want = append(want, d)
			}
		}
		if !slices.Equal(got, want) {
			t.Fatalf("on the %dth: got %v, want %v", day, got, want)
		}
		if slices.Contains(want, day) {
			done = append(done, jan(day))
		}
	}
}

func TestPlanNeverFillsADayTooFull(t *testing.T) {
	friday := make([]week, 10) // everything of Monday to Thursday was missed
	for i := range friday {
		friday[i] = week{perWeek: 3, started: jan(1)}
	}
	load := func(list [][]int) map[int]int {
		days := map[int]int{}
		for _, row := range list {
			for _, d := range row {
				days[d]++
			}
		}
		return days
	}
	for today := 4; today <= 10; today++ {
		days := load(planOf(t, today, friday...))
		for d := today; d <= 10; d++ {
			if days[d] != MaxADay {
				t.Errorf("on the %dth: %d steps on the %dth, want %d", today, days[d], d, MaxADay)
			}
		}
	}
	// A day that is finished stays finished.
	got := planOf(t, 8, friday...)
	for i, row := range got {
		if slices.Contains(row, 8) {
			friday[i].done = []time.Time{jan(8)}
		}
	}
	if days := load(planOf(t, 8, friday...)); days[8] != 0 {
		t.Errorf("%d new steps came after today's were done", days[8])
	}
}

func TestPlanLeavesDaysOffAlone(t *testing.T) {
	off := breaks{{jan(4), jan(7)}}
	for i, days := range plan([]week{{perWeek: 3, started: jan(1)}, {perWeek: 7, started: jan(1)}}, jan(4), off) {
		if len(days) == 0 {
			t.Errorf("goal %d got nothing after the break", i)
		}
		for _, d := range days {
			if d.Date < "2027-01-08" {
				t.Errorf("goal %d has a step on %s", i, d.Date)
			}
		}
	}
}

func TestEveryGoalKeepsADay(t *testing.T) {
	list := make([]week, 20)
	for i := range list {
		list[i] = week{perWeek: 7, started: jan(1)}
	}
	list[5].perWeek = 0
	for i, days := range planOf(t, 4, list...) {
		if rests := i == 5; rests != (len(days) == 0) {
			t.Errorf("goal %d of 20 got %v", i+1, days)
		}
	}
	if got, want := allot([]week{{perWeek: 7}, {perWeek: 7}, {perWeek: 7}, {perWeek: 7}, {perWeek: 2}}), []int{7, 7, 5, 1, 1}; !slices.Equal(got, want) {
		t.Errorf("got %v, want %v", got, want)
	}
}
