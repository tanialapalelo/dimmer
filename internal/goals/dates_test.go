package goals

import (
	"encoding/json"
	"os"
	"slices"
	"testing"
	"time"
)

// The app shows the dates of new steps before they are saved, and has to come
// to the same ones: web/src/lib/spread.test.ts reads this file too.
func TestSpreadDates(t *testing.T) {
	data, err := os.ReadFile("testdata/spread.json")
	if err != nil {
		t.Fatal(err)
	}
	var cases []struct {
		Name, Start, Today string
		LastDone, Deadline *string
		Full               []string
		Steps, Want        []*string // of steps: null for Dimmer to choose, "none" for no date
	}
	if err := json.Unmarshal(data, &cases); err != nil {
		t.Fatal(err)
	}
	date := func(text *string) *time.Time {
		if text == nil || *text == "none" {
			return nil
		}
		d, err := time.Parse(time.DateOnly, *text)
		if err != nil {
			t.Fatal(err)
		}
		return &d
	}
	for _, c := range cases {
		steps := make([]openStep, len(c.Steps))
		for i, s := range c.Steps {
			steps[i] = openStep{due: date(s), own: s != nil}
		}
		got := spreadDates(steps, *date(&c.Start), *date(&c.Today), date(c.LastDone), date(c.Deadline),
			func(d time.Time) bool { return slices.Contains(c.Full, d.Format(time.DateOnly)) })
		for i := range max(len(got), len(c.Want)) {
			var have, want string
			if i < len(got) && got[i] != nil {
				have = got[i].Format(time.DateOnly)
			}
			if i < len(c.Want) && c.Want[i] != nil {
				want = *c.Want[i]
			}
			if have != want {
				t.Errorf("%s: step %d on %q, want %q", c.Name, i+1, have, want)
			}
		}
	}
}
