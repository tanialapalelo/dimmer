package goals_test

import (
	"testing"

	"github.com/tanialapalelo/dimmer/internal/goals"
)

func TestOnlyCountedGoalsAreTicked(t *testing.T) {
	for _, c := range []struct {
		kind, unit, step string
		want             bool
	}{
		{goals.Number, "books", "Read 10 pages", true},
		{goals.Number, "books", "", false}, // nothing to tick
		{goals.Number, "IDR", "Save a little", false},
		{goals.Number, "hari", "Tidak merokok", false}, // each day is one
		{goals.Habit, "", "Run", false},
	} {
		g := goals.Goal{Input: goals.Input{Kind: c.kind, Unit: c.unit, StepMedium: c.step}}
		if got := g.Ticks(); got != c.want {
			t.Errorf("%+v: got %v", c, got)
		}
		if c.want && g.Step("low", "en") != c.step { // without a small one the step itself
			t.Errorf("low: %q", g.Step("low", "en"))
		}
	}
}
