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
		now  time.Time
		sent bool
		want string
	}{
		"highest ranked goal wins":       {[]goals.Goal{first, second}, at(5, "19:30"), false, "1"},
		"a lower goal gets its own days": {[]goals.Goal{first, second}, at(8, "19:30"), false, "2"},
		"only the top three remind":      {[]goals.Goal{first, first, first, goal("4", 8)}, at(8, "19:30"), false, ""},
		"no goal today":                  {[]goals.Goal{first}, at(6, "19:30"), false, ""},
		"no goals at all":                {nil, at(5, "19:30"), false, ""},
		"not before its time":            {[]goals.Goal{first}, at(5, "19:29"), false, ""},
		"a late start still sends":       {[]goals.Goal{first}, at(5, "20:29"), false, "1"},
		"too late":                       {[]goals.Goal{first}, at(5, "20:31"), false, ""},
		"once per day":                   {[]goals.Goal{first}, at(5, "19:30"), true, ""},
		"already done today":             {[]goals.Goal{done(first), second}, at(5, "19:30"), false, ""},
	} {
		got, ok := Due(c.list, c.now, "19:30", c.sent)
		if ok != (c.want != "") || got.ID != c.want {
			t.Errorf("%s: got %q, %v, want %q", name, got.ID, ok, c.want)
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
