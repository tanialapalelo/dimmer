package goals_test

import (
	"context"
	"testing"

	"github.com/tanialapalelo/dimmer/internal/goals"
)

func TestNoteStaysWhenATickIsTakenBack(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	b.on(1, 5)
	id := b.add(goals.Input{Title: "Run", StepLow: "a", StepMedium: "b", StepFull: "c", PerWeek: 3})
	b.must(b.s.MarkDone(ctx, b.u, id, "", "medium", ""))
	b.must(b.s.SetNote(ctx, b.u, id, "", "Felt light."))
	b.must(b.s.UndoDone(ctx, b.u, id, ""))
	list, err := b.s.List(ctx, b.u)
	b.must(err)
	if list[0].Note != "Felt light." || list[0].DoneToday {
		t.Fatalf("got %+v", list[0])
	}
	// The next day starts empty, and yesterday can still be written about.
	b.on(1, 6)
	b.must(b.s.SetNote(ctx, b.u, id, "2027-01-05", "Felt very light."))
	list, err = b.s.List(ctx, b.u)
	b.must(err)
	r, err := b.s.Review(ctx, b.u, "week", "")
	b.must(err)
	if list[0].Note != "" || len(r.Notes) != 1 || r.Notes[0] != (goals.Note{GoalID: id, Date: "2027-01-05", Note: "Felt very light."}) {
		t.Fatalf("note %q, review %+v", list[0].Note, r.Notes)
	}
	r, err = b.s.Review(ctx, b.u, "month", "2026-12-31")
	b.must(err)
	if len(r.Notes) != 0 {
		t.Fatalf("a note in the wrong month: %+v", r.Notes)
	}
}

func TestUpcomingWeeks(t *testing.T) {
	b := newBook(t)
	b.on(1, 7) // a Thursday
	b.add(goals.Input{Title: "Run", StepLow: "a", StepMedium: "b", StepFull: "c", PerWeek: 3})
	b.must(b.s.StartBreak(context.Background(), b.u, "2027-01-17"))
	weeks, err := b.s.Upcoming(context.Background(), b.u, 4)
	b.must(err)
	if len(weeks) != 4 {
		t.Fatalf("%d weeks", len(weeks))
	}
	for i, want := range []int{0, 0, 3, 3} { // days off have no steps
		if got := len(weeks[i][0].Week); got != want {
			t.Errorf("week %d: %d days, want %d", i, got, want)
		}
	}
	if d := weeks[2][0].Week[0].Date; d < "2027-01-18" || d > "2027-01-24" {
		t.Errorf("third week starts at %s", d)
	}
}
