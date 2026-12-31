// Package reminder decides which step to send, sends it once a day and takes the answer.
package reminder

import (
	"slices"
	"time"

	"github.com/tanialapalelo/dimmer/internal/goals"
)

// sendWindow is how late a reminder may still go out, for example after a restart.
const sendWindow = time.Hour

// silentLimit is how many unanswered reminders in a row make a goal start low.
const silentLimit = 3

// Slot returns the day whose reminder may go out now, if any. Now is in the
// user's time zone. A reminder set just before midnight still belongs to its
// own day when it goes out a little after.
func Slot(now time.Time, remindAt string) (day time.Time, ok bool) {
	clock, err := time.Parse("15:04", remindAt)
	if err != nil {
		return time.Time{}, false
	}
	y, m, d := now.Date()
	for _, date := range []int{d, d - 1} {
		at := time.Date(y, m, date, clock.Hour(), clock.Minute(), 0, 0, now.Location())
		if late := now.Sub(at); late >= 0 && late <= sendWindow {
			return time.Date(y, m, date, 0, 0, 0, 0, time.UTC), true
		}
	}
	return time.Time{}, false
}

// lateEvery is how often a step whose day has passed is named again. Every day
// would be nagging, and never would lose it.
const lateEvery = 7

// Due returns the goals that still have a step to do on day, in priority order
// like list. The first is the one to remind about. A step that is late comes
// back the day after, and then once a week.
func Due(list []goals.Goal, day time.Time) []goals.Goal {
	date := day.Format(time.DateOnly)
	var due []goals.Goal
	for _, g := range list {
		if !g.DoneToday && (late(g, day) || slices.ContainsFunc(g.Week, func(d goals.Day) bool { return d.Date == date })) {
			due = append(due, g)
		}
	}
	return due
}

func late(g goals.Goal, day time.Time) bool {
	if g.Next == nil || g.Next.Due == nil || g.Reached != nil {
		return false
	}
	due, err := time.Parse(time.DateOnly, *g.Next.Due)
	return err == nil && int(day.Sub(due).Hours()/24)%lateEvery == 1
}

// Level is where the next reminder starts, given whether each of the goal's
// last three reminders was answered.
func Level(lastThreeAnswered []bool) string {
	if len(lastThreeAnswered) >= silentLimit && !slices.Contains(lastThreeAnswered, true) {
		return "low"
	}
	return "medium"
}
