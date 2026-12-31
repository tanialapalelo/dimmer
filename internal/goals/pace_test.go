package goals_test

import (
	"context"
	"slices"
	"testing"

	"github.com/tanialapalelo/dimmer/internal/goals"
)

func TestPaceIsAskedOnceAfterTheFirstWeek(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	asks := func() bool {
		t.Helper()
		yes, err := b.s.AsksPace(ctx, b.u)
		b.must(err)
		return yes
	}
	if asks() {
		t.Error("asked without a goal")
	}
	often, own, once := input("Exercise 2 times a week"), input("Own"), input("Once")
	own.Kind, own.Days, own.PerWeek, once.PerWeek = goals.Habit, []int{1, 3, 5}, 3, 1
	for _, in := range []goals.Input{often, own, once} {
		b.add(in)
	}
	b.on(1, 7)
	if asks() {
		t.Error("asked before the week was over")
	}
	b.on(1, 8)
	if !asks() {
		t.Error("not asked after a week")
	}
	b.must(b.s.StartBreak(ctx, b.u, "2027-01-09"))
	if asks() {
		t.Error("asked in a break")
	}
	b.on(1, 10)
	before := b.list()
	if err := b.s.SetPace(ctx, b.u, "faster"); err == nil {
		t.Error("an unknown answer was saved")
	}
	b.must(b.s.SetPace(ctx, b.stranger(), "less"))
	b.must(b.s.SetPace(ctx, b.u, "less"))
	b.must(b.s.SetPace(ctx, b.u, "less")) // a second tap
	if asks() {
		t.Error("asked twice")
	}
	after := b.list()
	if after[0].Title != "Exercise once a week" || after[1].Title != "Own" {
		t.Errorf("names after less: %q, %q", after[0].Title, after[1].Title)
	}
	if after[0].PerWeek != before[0].PerWeek-1 || after[1].PerWeek != 2 || !slices.Equal(after[1].Days, []int{1, 3}) || after[2].PerWeek != 1 {
		t.Errorf("after less: %d, %d %v, %d", after[0].PerWeek, after[1].PerWeek, after[1].Days, after[2].PerWeek)
	}
}

func TestMorePaceLeavesChosenDaysAlone(t *testing.T) {
	b := newBook(t)
	own, full := input("Own"), input("Full")
	own.Kind, own.Days, own.PerWeek, full.PerWeek = goals.Habit, []int{2, 4}, 2, 7
	b.add(input("Often"))
	b.add(own)
	b.add(full)
	b.must(b.s.SetPace(context.Background(), b.u, "more"))
	got := b.list()
	if got[0].PerWeek != input("Often").PerWeek+1 || got[1].PerWeek != 2 || !slices.Equal(got[1].Days, []int{2, 4}) || got[2].PerWeek != 7 {
		t.Errorf("after more: %d, %d %v, %d", got[0].PerWeek, got[1].PerWeek, got[1].Days, got[2].PerWeek)
	}
}
