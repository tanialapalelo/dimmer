package reminder

import (
	"testing"
	"time"

	"github.com/tanialapalelo/dimmer/internal/goals"
)

// 5 January 2027 is a Tuesday.
func at(day int, clock string) time.Time {
	c, err := time.Parse("15:04", clock)
	if err != nil {
		panic(err)
	}
	return time.Date(2027, 1, day, c.Hour(), c.Minute(), 0, 0, time.UTC)
}

// goal has a step on each of these days in January 2027.
func goal(id string, days ...int) goals.Goal {
	g := goals.Goal{ID: id}
	for _, d := range days {
		g.Week = append(g.Week, goals.Day{Date: at(d, "00:00").Format(time.DateOnly)})
	}
	return g
}

func done(g goals.Goal) goals.Goal { g.DoneToday = true; return g }

func TestDue(t *testing.T) {
	first, second := goal("1", 5), goal("2", 5, 8)
	for name, c := range map[string]struct {
		list []goals.Goal
		day  int
		want string
	}{
		"highest ranked goal wins":       {[]goals.Goal{first, second}, 5, "1"},
		"a lower goal gets its own days": {[]goals.Goal{first, second}, 8, "2"},
		"every goal can remind":          {[]goals.Goal{first, first, first, goal("4", 8)}, 8, "4"},
		"no goal today":                  {[]goals.Goal{first}, 6, ""},
		"no goals at all":                {nil, 5, ""},
		"goes on when the first is done": {[]goals.Goal{done(first), second}, 5, "2"},
		"everything is done":             {[]goals.Goal{done(first), done(second)}, 5, ""},
	} {
		got := ""
		if due := Due(c.list, at(c.day, "00:00")); len(due) > 0 {
			got = due[0].ID
		}
		if got != c.want {
			t.Errorf("%s: got %q, want %q", name, got, c.want)
		}
	}
}

func TestSlot(t *testing.T) {
	for name, c := range map[string]struct {
		now      time.Time
		remindAt string
		want     int // the day of January, 0 for none
	}{
		"not before its time":      {at(5, "19:29"), "19:30", 0},
		"on time":                  {at(5, "19:30"), "19:30", 5},
		"a late start still sends": {at(5, "20:29"), "19:30", 5},
		"too late":                 {at(5, "20:31"), "19:30", 0},
		"a try after midnight":     {at(6, "00:20"), "23:59", 5},
		"its own day comes first":  {at(6, "23:59"), "23:59", 6},
		"midnight itself":          {at(6, "00:00"), "00:00", 6},
		"no time":                  {at(5, "19:30"), "", 0},
	} {
		day, ok := Slot(c.now, c.remindAt)
		if ok != (c.want != 0) || ok && day.Day() != c.want {
			t.Errorf("%s: got %v, %v, want %d", name, day, ok, c.want)
		}
	}
}

func TestThreeSilentRemindersGoLow(t *testing.T) {
	for _, c := range []struct {
		answered []bool
		want     string
	}{
		{[]bool{false, false, false}, "low"},
		{[]bool{true, false, false}, "medium"},
		{[]bool{false, false, true}, "medium"},
		{[]bool{false, false}, "medium"},
		{nil, "medium"},
	} {
		if got := Level(c.answered); got != c.want {
			t.Errorf("%v: got %s, want %s", c.answered, got, c.want)
		}
	}
}
