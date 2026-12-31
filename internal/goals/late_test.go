package goals_test

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/tanialapalelo/dimmer/internal/goals"
)

func TestAmountsOfOneDayAreLimited(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	id := b.add(goals.Input{Kind: goals.Number, Title: "Save", PerWeek: 1, Target: new(1000.0)})
	add := func(n int) error {
		return b.s.AddAmount(ctx, b.u, id, goals.Amount{ID: fmt.Sprintf("00000000-0000-4000-8000-%012d", n), Amount: 1})
	}
	for n := range 50 {
		b.must(add(n))
	}
	var invalid *goals.InvalidError
	if err := add(50); !errors.As(err, &invalid) {
		t.Fatalf("one too many: %v", err)
	}
	b.must(add(49)) // sent again after a lost answer
	if g := b.list()[0]; *g.Value != 50 || g.Added != 50 {
		t.Fatalf("value %v, added %v", *g.Value, g.Added)
	}
	b.now = b.now.AddDate(0, 0, 1)
	b.must(add(51))
}

func TestUndoLeavesACorrectedNumberAlone(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	id := b.add(goals.Input{Kind: goals.Number, Title: "Save", PerWeek: 1, Target: new(1000.0)})
	b.on(1, 5)
	b.must(b.s.AddAmount(ctx, b.u, id, goals.Amount{ID: "00000000-0000-4000-8000-000000000001", Day: "2027-01-04", Amount: 100}))
	b.must(b.s.AddAmount(ctx, b.u, id, goals.Amount{ID: "00000000-0000-4000-8000-000000000002", Amount: 500}))
	b.value(id, 50)
	b.must(b.s.UndoDone(ctx, b.u, id, ""))
	b.must(b.s.UndoDone(ctx, b.u, id, "2027-01-04"))
	if g := b.list()[0]; *g.Value != 50 || g.DoneToday {
		t.Fatalf("value %v, done %v", *g.Value, g.DoneToday)
	}
	b.must(b.s.AddAmount(ctx, b.u, id, goals.Amount{ID: "00000000-0000-4000-8000-000000000003", Amount: 5}))
	b.must(b.s.UndoDone(ctx, b.u, id, "")) // added after it, so this one can go
	if g := b.list()[0]; *g.Value != 50 {
		t.Fatalf("value %v", *g.Value)
	}
}

// Someone answers the notification of the 5th on the 9th.
func TestALateAnswerPlansNothingInThePast(t *testing.T) {
	for name, answer := range map[string]func(b *book, tx pgx.Tx, id, step string) error{
		"put off": func(b *book, tx pgx.Tx, id, _ string) error {
			return b.s.PutOff(context.Background(), tx, id, date(5), date(9))
		},
		"done": func(b *book, tx pgx.Tx, id, step string) error {
			return b.s.Finish(context.Background(), tx, id, date(5), "medium", step)
		},
	} {
		t.Run(name, func(t *testing.T) {
			b := newBook(t)
			ctx := context.Background()
			in := project("License")
			in.Deadline = new("2027-01-08")
			b.on(1, 5)
			id := b.add(in)
			b.must(b.s.SetPieces(ctx, b.u, id, []goals.PieceInput{{Title: "A"}, {Title: "B"}, {Title: "C"}}))
			step := b.list()[0].Pieces[0].ID
			b.on(1, 9)
			b.must(pgx.BeginFunc(ctx, b.db, func(tx pgx.Tx) error { return answer(b, tx, id, step) }))
			for _, d := range b.dates() {
				if d < "2027-01-09" {
					t.Errorf("open steps on %v", b.dates())
				}
			}
			if p := b.list()[0].Pieces[0]; name == "done" && (p.DoneOn == nil || *p.DoneOn != "2027-01-05") {
				t.Errorf("done on %v", p.DoneOn)
			}
		})
	}
}

func date(day int) time.Time { return time.Date(2027, 1, day, 0, 0, 0, 0, time.UTC) }

func TestPaceOnlyRenamesTheNumberOfDays(t *testing.T) {
	b := newBook(t)
	often, first := input("once a week is not enough"), input("2x seminggu lari")
	often.PerWeek, first.PerWeek = 3, 2
	single := input("once a week: swim")
	single.PerWeek = 1
	for _, in := range []goals.Input{often, first, single} {
		b.add(in)
	}
	b.must(b.s.SetPace(context.Background(), b.u, "more"))
	for i, want := range []string{"once a week is not enough", "3x seminggu lari", "2 times a week: swim"} {
		if got := b.list()[i].Title; got != want {
			t.Errorf("%q, want %q", got, want)
		}
	}
}
