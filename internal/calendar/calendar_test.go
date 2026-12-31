package calendar

import (
	"strings"
	"testing"
	"time"
	"unicode/utf8"

	"github.com/tanialapalelo/dimmer/internal/goals"
)

var jakarta = time.FixedZone("Asia/Jakarta", 7*3600)

func sample(title string, days ...goals.Day) goals.Goal {
	g := goals.Goal{ID: "id-" + title[:1], Week: days}
	g.Title, g.StepLow, g.StepMedium = title, "Walk", "Run 3 km"
	return g
}

func write(language string, weeks ...[]goals.Goal) string {
	return string(Write(weeks, "19:30", jakarta, language, time.Date(2027, 1, 4, 9, 0, 0, 0, jakarta)))
}

func TestStepsFollowEachOther(t *testing.T) {
	run := sample("Run", goals.Day{Date: "2027-01-05"})
	run.Next = &goals.Piece{Title: "Buy shoes"}
	later := sample("Run", goals.Day{Date: "2027-01-12"})
	later.Next = run.Next
	got := write("en", []goals.Goal{run, sample("Save", goals.Day{Date: "2027-01-05"}, goals.Day{Date: "2027-01-04", Done: true})}, []goals.Goal{later})
	for _, want := range []string{
		"UID:id-R-2027-01-05@dimmer\r\n", "DTSTART:20270105T123000Z\r\nDTEND:20270105T130000Z\r\nSUMMARY:Run\r\nDESCRIPTION:Buy shoes\\nLow energy: Walk\r\n",
		"DTSTART:20270105T130000Z\r\n",                      // the second goal of that day
		"SUMMARY:Done: Save\r\n",                            // finished today
		"DESCRIPTION:Run 3 km\\nLow energy: Walk\r\nTRANSP", // which piece is next in a week isn't known
	} {
		if !strings.Contains(got, want) {
			t.Errorf("missing %q in\n%s", want, got)
		}
	}
	if n := strings.Count(got, "BEGIN:VEVENT"); n != 4 || strings.Count(got, "END:VEVENT") != n {
		t.Errorf("%d events", n)
	}
	if id := write("id", []goals.Goal{run}); !strings.Contains(id, "Energi rendah: Walk") {
		t.Errorf("not Indonesian:\n%s", id)
	}
}

func TestLastDay(t *testing.T) {
	soon, past, reached := sample("Soon"), sample("Past"), sample("Reached")
	soon.Deadline, past.Deadline, reached.Deadline = new("2027-12-31"), new("2027-01-03"), new("2027-12-31")
	reached.Reached = new("2027-01-02")
	got := write("en", []goals.Goal{soon, past, reached})
	if !strings.Contains(got, "DTSTART;VALUE=DATE:20271231\r\nDTEND;VALUE=DATE:20280101\r\nSUMMARY:Last day: Soon\r\n") || strings.Count(got, "BEGIN:VEVENT") != 1 {
		t.Errorf("got\n%s", got)
	}
}

// What someone types can never add a line of its own, and long lines are cut
// where the standard wants it, never inside a character.
func TestTypedTextStaysInItsLine(t *testing.T) {
	g := sample(`A; b, c\`+"\r\nBEGIN:VALARM\nX", goals.Day{Date: "2027-01-05"})
	g.StepMedium = strings.Repeat("ü日🙂", 40)
	got := write("en", []goals.Goal{g})
	if !strings.Contains(got, `SUMMARY:A\; b\, c\\\nBEGIN:VALARM\nX`) {
		t.Errorf("got\n%s", got)
	}
	for l := range strings.SplitSeq(strings.TrimSuffix(got, "\r\n"), "\r\n") {
		if len(l) > 75 || !utf8.ValidString(l) || strings.ContainsAny(l, "\r\n") {
			t.Errorf("bad line %q", l)
		}
		if strings.HasPrefix(l, "BEGIN:VALARM") {
			t.Error("typed text became a line")
		}
	}
	if !strings.Contains(strings.ReplaceAll(got, "\r\n ", ""), g.StepMedium) {
		t.Error("the long step changed")
	}
}

func TestLateStepsStayOnTheirDay(t *testing.T) {
	day := goals.Day{Date: "2027-01-05"}
	got := string(Write([][]goals.Goal{{sample("A", day), sample("B", day), sample("C", day)}}, "23:15", jakarta, "en", time.Date(2027, 1, 4, 9, 0, 0, 0, jakarta)))
	for _, start := range []string{"153000", "160000", "163000"} { // 22:30, 23:00 and 23:30 in Jakarta
		if !strings.Contains(got, "DTSTART:20270105T"+start+"Z") {
			t.Errorf("no step at %s in\n%s", start, got)
		}
	}
}

func TestNoStepsAfterTheLastDay(t *testing.T) {
	days := []goals.Day{{Date: "2027-01-05"}, {Date: "2027-01-06"}, {Date: "2027-01-07"}}
	soon, past := sample("Soon", days...), sample("Past", days...)
	soon.Deadline, past.Deadline = new("2027-01-06"), new("2027-01-03")
	got := write("en", []goals.Goal{soon, past})
	if strings.Contains(got, "id-S-2027-01-07") || !strings.Contains(got, "id-S-2027-01-06") {
		t.Errorf("steps after the last day:\n%s", got)
	}
	if !strings.Contains(got, "id-P-2027-01-07") { // the app still plans it, so the calendar does too
		t.Errorf("a goal that goes on is missing:\n%s", got)
	}
}
