// Package calendar writes the planned steps as an iCalendar file (RFC 5545),
// which Google Calendar, Apple Calendar and Outlook can follow.
package calendar

import (
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/tanialapalelo/dimmer/internal/goals"
)

// Weeks is how far ahead the calendar goes, this week included.
const Weeks = 4

// slot is how long one step takes in the calendar. The next one of that day
// starts when it ends.
const slot = 30 * time.Minute

var indonesian = map[string]string{
	"Low energy: %s": "Energi rendah: %s",
	"Last day: %s":   "Hari terakhir: %s",
	"Done: %s":       "Selesai: %s",
}

func say(language, format, value string) string {
	if text, ok := indonesian[format]; ok && language == "id" {
		format = text
	}
	return fmt.Sprintf(format, value)
}

// Write returns the calendar. weeks holds the goals as planned in each week,
// this one first; remindAt is a time like "19:30" in loc.
func Write(weeks [][]goals.Goal, remindAt string, loc *time.Location, language string, now time.Time) []byte {
	var b strings.Builder
	line := func(name, value string) { fold(&b, name+":"+value) }
	stamp := now.UTC().Format("20060102T150405Z")

	line("BEGIN", "VCALENDAR")
	line("VERSION", "2.0")
	line("PRODID", "-//Dimmer//Dimmer//EN")
	line("CALSCALE", "GREGORIAN")
	line("METHOD", "PUBLISH")
	line("X-WR-CALNAME", "Dimmer")
	line("X-WR-TIMEZONE", loc.String())
	line("REFRESH-INTERVAL;VALUE=DURATION", "PT6H")
	line("X-PUBLISHED-TTL", "PT6H")

	event := func(id, summary, description string, when func()) {
		line("BEGIN", "VEVENT")
		line("UID", id+"@dimmer")
		line("DTSTAMP", stamp)
		when()
		line("SUMMARY", escape(summary))
		if description != "" {
			line("DESCRIPTION", escape(description))
		}
		line("TRANSP", "TRANSPARENT") // a small step doesn't make someone busy
		line("END", "VEVENT")
	}

	clock, err := time.Parse("15:04", remindAt)
	if err != nil {
		clock = time.Date(0, 1, 1, 19, 30, 0, 0, time.UTC)
	}
	today := now.In(loc).Format(time.DateOnly)
	// The app goes on after a last day that passed, but steps after one that is
	// still to come would look strange beside it.
	shown := func(g goals.Goal, d goals.Day) bool {
		return d.Done || g.Deadline == nil || *g.Deadline < today || d.Date <= *g.Deadline
	}
	count := map[string]int{} // steps on each day
	for _, list := range weeks {
		for _, g := range list {
			for _, d := range g.Week {
				if shown(g, d) {
					count[d.Date]++
				}
			}
		}
	}
	taken := map[string]int{} // of those, the ones that have their time
	for i, list := range weeks {
		for _, g := range list {
			for _, d := range g.Week {
				day, err := time.Parse(time.DateOnly, d.Date)
				if err != nil || !shown(g, d) {
					continue
				}
				// Late in the evening the steps start earlier, so all of them end by midnight.
				first := min(clock.Hour()*60+clock.Minute(), 24*60-count[d.Date]*int(slot.Minutes()))
				start := time.Date(day.Year(), day.Month(), day.Day(), 0, first, 0, 0, loc).Add(time.Duration(taken[d.Date]) * slot)
				taken[d.Date]++
				summary := g.Title
				// Which piece comes next is only known for the days close by.
				about := []string{say(language, "Low energy: %s", g.StepLow)}
				if d.Done {
					summary, about = say(language, "Done: %s", g.Title), nil
				} else if i == 0 {
					about = append([]string{g.Step("medium")}, about...)
				} else {
					about = append([]string{g.StepMedium}, about...)
				}
				event(g.ID+"-"+d.Date, summary, strings.Join(about, "\n"), func() {
					line("DTSTART", start.UTC().Format("20060102T150405Z"))
					line("DTEND", start.Add(slot).UTC().Format("20060102T150405Z"))
				})
			}
		}
	}
	if len(weeks) > 0 {
		for _, g := range weeks[0] {
			if g.Deadline == nil || g.Reached != nil || *g.Deadline < today {
				continue
			}
			day, err := time.Parse(time.DateOnly, *g.Deadline)
			if err != nil {
				continue
			}
			event(g.ID+"-last", say(language, "Last day: %s", g.Title), "", func() {
				line("DTSTART;VALUE=DATE", day.Format("20060102"))
				line("DTEND;VALUE=DATE", day.AddDate(0, 0, 1).Format("20060102"))
			})
		}
	}
	line("END", "VCALENDAR")
	return []byte(b.String())
}

var escaper = strings.NewReplacer(`\`, `\\`, ";", `\;`, ",", `\,`, "\r\n", `\n`, "\n", `\n`, "\r", `\n`)

// escape keeps what someone typed from ending the line it stands on.
func escape(text string) string { return escaper.Replace(text) }

// fold writes one line of at most 75 bytes, and goes on in lines that start
// with a space. It never cuts a character in two.
func fold(b *strings.Builder, text string) {
	room := 75
	for len(text) > room {
		cut := room
		for !utf8.RuneStart(text[cut]) {
			cut--
		}
		b.WriteString(text[:cut] + "\r\n ")
		text, room = text[cut:], 74
	}
	b.WriteString(text + "\r\n")
}
