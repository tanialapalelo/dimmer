package goals_test

import (
	"context"
	"slices"
	"sync"
	"testing"

	"github.com/tanialapalelo/dimmer/internal/goals"
)

func TestStreakCountsWeeksAndForgivesOne(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	b.on(1, 4) // a Monday
	in := input("Run")
	in.PerWeek = 4
	run := b.add(in)
	streak := func(weeks, toGo int, past ...string) {
		t.Helper()
		s, err := b.s.Streak(ctx, b.u)
		b.must(err)
		if s.Weeks != weeks || s.ToGo != toGo || s.Kept != (toGo == 0) || !slices.Equal(s.Past, past) {
			t.Fatalf("got %+v, want %d weeks, %d to go, past %v", s, weeks, toGo, past)
		}
	}
	done := func(day int) { t.Helper(); b.on(1, day); b.must(b.s.MarkDone(ctx, b.u, run, "", "low", "")) }

	streak(0, 2)
	done(4)
	streak(0, 1)
	done(6)
	streak(1, 0)
	b.must(b.s.UndoDone(ctx, b.u, run, "")) // half is not reached any more
	streak(0, 1)
	done(6)

	b.on(1, 11)
	streak(1, 2, "kept")
	b.on(1, 18) // one quiet week is forgiven
	streak(1, 2, "kept", "quiet")
	done(18)
	done(19)
	streak(2, 0, "kept", "quiet")

	in.PerWeek = 7 // a bigger plan or another goal never breaks an old week
	_, err := b.s.Update(ctx, b.u, run, in)
	b.must(err)
	read := b.add(input("Read"))
	streak(2, 0, "kept", "quiet")
	b.must(b.s.MarkDone(ctx, b.u, read, "", "low", ""))
	b.must(b.s.UndoDone(ctx, b.u, read, "")) // a slip doesn't cost the week
	b.must(b.s.UndoDone(ctx, b.u, read, ""))
	streak(2, 0, "kept", "quiet")
	b.on(1, 25)
	streak(2, 5, "kept", "quiet", "kept") // half of 7 and 2 a week

	b.must(b.s.Delete(ctx, b.u, run))
	if s, err := b.s.Streak(ctx, b.u); err != nil || s.Weeks != 2 {
		t.Fatalf("deleting a goal broke the streak: %+v, %v", s, err)
	}
	b.on(2, 8) // two quiet weeks in a row
	if s, err := b.s.Streak(ctx, b.u); err != nil || s.Weeks != 0 {
		t.Fatalf("got %+v, %v", s, err)
	}
	if s, err := b.s.Streak(ctx, b.stranger()); err != nil || s.Weeks != 0 || len(s.Past) != 0 {
		t.Fatalf("a stranger got %+v, %v", s, err)
	}
}

func TestStreakFollowsPieces(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	b.on(1, 4)
	in := input("Run")
	in.PerWeek = 2
	run := b.add(in)
	b.must(b.s.SetPieces(ctx, b.u, run, []goals.PieceInput{{Title: "Run 1 km"}}))
	list, err := b.s.List(ctx, b.u)
	b.must(err)
	for _, done := range []bool{true, false} {
		b.must(b.s.TickPiece(ctx, b.u, list[0].Next.ID, done))
		if s, err := b.s.Streak(ctx, b.u); err != nil || s.Kept != done {
			t.Fatalf("done %v: got %+v, %v", done, s, err)
		}
	}
}

func TestStreakSeesGoalsFinishedTogether(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	b.on(1, 4)
	in := input("Run")
	in.PerWeek = 2
	ids := []string{b.add(in), b.add(in)}
	var group sync.WaitGroup
	for _, id := range ids {
		group.Go(func() {
			if err := b.s.MarkDone(ctx, b.u, id, "", "medium", ""); err != nil {
				t.Error(err)
			}
		})
	}
	group.Wait()
	if s, err := b.s.Streak(ctx, b.u); err != nil || !s.Kept {
		t.Fatalf("got %+v, %v", s, err)
	}
}

func TestHistoryOfAYear(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	run := b.add(input("Run"))
	for _, day := range []int{1, 31} {
		b.on(1, day)
		b.must(b.s.MarkDone(ctx, b.u, run, "", "medium", ""))
	}
	b.on(12, 31)
	b.must(b.s.MarkDone(ctx, b.u, run, "", "medium", ""))
	h, err := b.s.History(ctx, b.u, "2027")
	b.must(err)
	if len(h.Steps) != 3 || h.Steps[2] != (goals.DoneStep{GoalID: run, Date: "2027-12-31"}) || h.Earlier {
		t.Fatalf("got %+v", h)
	}
	if h, err = b.s.History(ctx, b.u, "2028"); err != nil || len(h.Steps) != 0 || !h.Earlier {
		t.Fatalf("got %+v, %v", h, err)
	}
	if _, err = b.s.History(ctx, b.u, "20x"); err == nil {
		t.Fatal("accepted 20x")
	}
}
