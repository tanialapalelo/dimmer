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

// Due returns the goal to remind about now. list is in priority order and now
// is in the user's time zone. Only the highest-ranked goal of the day counts.
func Due(list []goals.Goal, now time.Time, remindAt string, sentToday bool) (goals.Goal, bool) {
	if sentToday {
		return goals.Goal{}, false
	}
	today := now.Format(time.DateOnly)
	for _, g := range list[:min(len(list), goals.Active)] {
		if !slices.ContainsFunc(g.Week, func(d goals.Day) bool { return d.Date == today }) {
			continue
		}
		clock, err := time.Parse("15:04", remindAt)
		if err != nil || g.DoneToday {
			return goals.Goal{}, false
		}
		y, m, d := now.Date()
		late := now.Sub(time.Date(y, m, d, clock.Hour(), clock.Minute(), 0, 0, now.Location()))
		if late < 0 || late > sendWindow {
			return goals.Goal{}, false
		}
		return g, true
	}
	return goals.Goal{}, false
}

// Level is where the next reminder starts, given whether each of the goal's
// last three reminders was answered.
func Level(lastThreeAnswered []bool) string {
	if len(lastThreeAnswered) >= silentLimit && !slices.Contains(lastThreeAnswered, true) {
		return "low"
	}
	return "medium"
}
