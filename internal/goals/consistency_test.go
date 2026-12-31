package goals_test

import (
	"context"
	"errors"
	"slices"
	"testing"

	"github.com/tanialapalelo/dimmer/internal/goals"
)

func TestYesterdayCanStillBeTicked(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	id := b.add(project("Run"))
	b.must(b.s.SetPieces(ctx, b.u, id, []goals.PieceInput{{Title: "One"}, {Title: "Two"}}))
	if y := b.list()[0].Yesterday; y != nil {
		t.Fatalf("a new goal has a yesterday: %+v", y)
	}
	b.must(b.s.DateStep(ctx, b.u, b.list()[0].Next.ID, new("2027-01-10"), true))
	b.on(1, 11) // a Monday: yesterday belongs to the week before
	if y := b.list()[0].Yesterday; y == nil || y.Done {
		t.Fatalf("got %+v, want a missed step", y)
	}
	one := b.list()[0].Next.ID
	b.must(b.s.MarkDone(ctx, b.u, id, "2027-01-10", "medium", one))
	g := b.list()[0]
	if !g.Yesterday.Done || g.Yesterday.Step != "One" || g.DoneToday || g.Next.Title != "Two" {
		t.Fatalf("got %+v", g)
	}
	h, err := b.s.History(ctx, b.u, "2027-01")
	b.must(err)
	if len(h.Steps) != 1 || h.Steps[0].Date != "2027-01-10" || !slices.Equal(h.Steps[0].Did, []string{"One"}) {
		t.Fatalf("history %+v", h)
	}
	b.must(b.s.UndoDone(ctx, b.u, id, "2027-01-10"))
	if g := b.list()[0]; g.Yesterday.Done || g.Next.Title != "One" {
		t.Fatalf("after undoing: %+v", g)
	}
	for _, day := range []string{"2027-01-09", "2027-01-12", "nonsense"} {
		var invalid *goals.InvalidError
		if err := b.s.MarkDone(ctx, b.u, id, day, "low", ""); !errors.As(err, &invalid) {
			t.Errorf("%s: got %v", day, err)
		}
		if err := b.s.UndoDone(ctx, b.u, id, day); !errors.As(err, &invalid) {
			t.Errorf("undo %s: got %v", day, err)
		}
	}
}

func TestTickingYesterdayKeepsLastWeek(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	b.on(1, 4)
	in := input("Run")
	in.PerWeek = 2
	id := b.add(in)
	b.on(1, 11)
	b.must(b.s.MarkDone(ctx, b.u, id, "2027-01-10", "low", ""))
	s, err := b.s.Streak(ctx, b.u)
	b.must(err)
	if s.Weeks != 1 || s.Kept || len(s.Past) != 1 || s.Past[0] != "kept" {
		t.Fatalf("got %+v", s)
	}
}

func TestStreakNeedsMoreThanEveryOtherWeek(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	b.on(1, 4)
	in := input("Run")
	in.PerWeek = 1
	id := b.add(in)
	// Kept or not, week after week, and the streak at the end of each.
	for i, c := range []struct {
		kept bool
		want int
	}{
		{true, 1}, {false, 1}, {true, 2}, {false, 0}, // the second quiet week came too soon
		{true, 1}, {true, 2}, {false, 2}, {true, 3}, {true, 4}, {true, 5}, {false, 5}, {true, 6},
	} {
		b.on(1, 4+7*i)
		if c.kept {
			b.must(b.s.MarkDone(ctx, b.u, id, "", "low", ""))
		}
		b.on(1, 4+7*(i+1))
		s, err := b.s.Streak(ctx, b.u)
		b.must(err)
		if s.Weeks != c.want {
			t.Fatalf("after week %d: %d weeks, want %d", i+1, s.Weeks, c.want)
		}
	}
}

func TestBreak(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	b.on(1, 4)
	in := input("Run")
	in.PerWeek = 7
	id := b.add(in)
	for day := 4; day < 8; day++ {
		b.on(1, day)
		b.must(b.s.MarkDone(ctx, b.u, id, "", "low", ""))
	}
	b.on(1, 11)
	for _, until := range []string{"2027-01-10", "2027-05-01", ""} {
		var invalid *goals.InvalidError
		if err := b.s.StartBreak(ctx, b.u, until); !errors.As(err, &invalid) {
			t.Errorf("until %q: got %v", until, err)
		}
	}
	b.must(b.s.StartBreak(ctx, b.u, "2027-01-20"))
	b.must(b.s.StartBreak(ctx, b.u, "2027-01-31")) // longer after all
	if g := b.list()[0]; len(g.Week) != 0 {
		t.Fatalf("planned during a break: %+v", g.Week)
	}
	until, err := b.s.BreakUntil(ctx, b.u)
	b.must(err)
	if until != "2027-01-31" {
		t.Fatalf("until %q", until)
	}
	b.on(1, 28) // back early, on a Thursday
	b.must(b.s.EndBreak(ctx, b.u))
	if g := b.list()[0]; len(g.Week) != 4 || g.Yesterday != nil {
		t.Fatalf("after the break: %+v", g)
	}
	s, err := b.s.Streak(ctx, b.u)
	b.must(err)
	if s.Weeks != 1 || s.ToGo != 2 || len(s.Past) != 3 || s.Past[1] != "off" || s.Past[2] != "off" {
		t.Fatalf("streak %+v, want 1 week, and half of four days to go", s)
	}
	if r := b.review("month", "").Goals[0]; r.Planned != 8 { // 4 to 10 January, and today
		t.Fatalf("planned %d, want 8", r.Planned)
	}
	if off, err := b.s.IsOff(ctx, b.stranger(), b.now); err != nil || off {
		t.Fatalf("a stranger is on a break: %v", err)
	}
	b.must(b.s.StartBreak(ctx, b.u, "2027-01-28"))
	b.must(b.s.EndBreak(ctx, b.u)) // a slip leaves nothing behind
	if until, err := b.s.BreakUntil(ctx, b.u); err != nil || until != "" {
		t.Fatalf("until %q, %v", until, err)
	}
}

func TestReachedGoalLeavesThePlan(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	b.on(1, 4)
	id, other := b.add(input("Run")), b.add(input("Read"))
	b.on(1, 6)
	b.must(b.s.MarkDone(ctx, b.u, id, "", "medium", ""))
	b.must(b.s.SetReached(ctx, b.u, id, true))
	b.on(1, 7)
	b.must(b.s.SetReached(ctx, b.u, id, true)) // again keeps the first day
	g := b.list()[0]
	if g.Reached == nil || *g.Reached != "2027-01-06" || len(g.Week) != 1 || !g.Week[0].Done || g.Steps != 1 {
		t.Fatalf("got %+v", g)
	}
	r := b.review("week", "")
	if len(r.Goals) != 2 || r.Goals[0].Verdict != "reached" || r.Goals[0].Pace != "" || r.Goals[0].After != nil {
		t.Fatalf("review %+v", r.Goals)
	}
	b.on(1, 12)
	if r := b.review("week", ""); len(r.Goals) != 1 || r.Goals[0].GoalID != other {
		t.Fatalf("still reviewed a week later: %+v", r.Goals)
	}
	if r := b.review("week", "2027-01-05"); r.Goals[0].Verdict != "reached" {
		t.Fatalf("looking back: %+v", r.Goals[0])
	}
	b.must(b.s.SetReached(ctx, b.u, id, false))
	if g := b.list()[0]; g.Reached != nil || len(g.Week) == 0 {
		t.Fatalf("back in the plan: %+v", g)
	}
	if err := b.s.SetReached(ctx, b.stranger(), id, true); !errors.Is(err, goals.ErrNotFound) {
		t.Fatalf("a stranger: %v", err)
	}
}

func TestReviewWeighsEveryFeeling(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	id := b.add(input("Calm"))
	for i, feeling := range []int{1, 1, 1, 0} {
		b.on(1, 3+7*i)
		b.must(b.s.CheckIn(ctx, b.u, "", []goals.CheckIn{{GoalID: id, Feeling: &feeling}}))
	}
	if g := b.review("month", "").Goals[0]; g.Verdict != "closer" {
		t.Fatalf("three times closer and once the same: %+v", g)
	}
}

func TestReviewSeesStepsBetweenPieces(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	b.on(1, 4)
	id := b.add(project("Write"))
	b.must(b.s.SetPieces(ctx, b.u, id, []goals.PieceInput{{Title: "A"}, {Title: "B"}}))
	if g := b.review("week", "").Goals[0]; g.Verdict != "unknown" {
		t.Fatalf("on the first day: %+v", g)
	}
	b.on(1, 6)
	b.must(b.s.MarkDone(ctx, b.u, id, "", "low", ""))
	if g := b.review("week", "").Goals[0]; g.Verdict != "going" || g.Done != 1 {
		t.Fatalf("a low step: %+v", g)
	}
}

func TestReviewNeedsANumberToCallItBehind(t *testing.T) {
	b := newBook(t)
	in := input("Save")
	in.Start, in.Target, in.Deadline = new(0.0), new(100.0), new("2027-12-31")
	id := b.add(in)
	b.on(3, 1)
	if g := b.review("month", "").Goals[0]; g.Pace != "" || g.Expected != nil {
		t.Fatalf("never filled in: %+v", g)
	}
	b.value(id, 1)
	if g := b.review("month", "").Goals[0]; g.Pace != "behind" {
		t.Fatalf("filled in today: %+v", g)
	}
	b.on(4, 1)
	if g := b.review("month", "").Goals[0]; g.Pace != "" {
		t.Fatalf("a month old: %+v", g)
	}
}

func TestLookingBackOnMondayCountsForLastWeek(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	id := b.add(input("Calm"))
	items := []goals.CheckIn{{GoalID: id, Feeling: new(1)}}
	b.on(1, 12) // Tuesday
	b.must(b.s.CheckIn(ctx, b.u, "2027-01-10", items))
	if g := b.review("week", "2027-01-10").Goals[0]; g.Verdict != "closer" {
		t.Fatalf("last week: %+v", g)
	}
	if g := b.review("week", "").Goals[0]; g.Verdict != "unknown" {
		t.Fatalf("this week: %+v", g)
	}
	b.on(1, 13)
	var invalid *goals.InvalidError
	if err := b.s.CheckIn(ctx, b.u, "2027-01-10", items); !errors.As(err, &invalid) {
		t.Fatalf("on Wednesday: %v", err)
	}
}

func TestAnsweringAStepBringsNoOther(t *testing.T) {
	for name, answer := range map[string]func(b *book, id string) error{
		"done":  func(b *book, id string) error { return b.s.MarkDone(context.Background(), b.u, id, "", "low", "") },
		"later": func(b *book, id string) error { return b.s.NotToday(context.Background(), b.u, id) },
	} {
		t.Run(name, func(t *testing.T) {
			b := newBook(t)
			b.on(1, 4)
			in := input("A")
			in.PerWeek = 3
			b.add(in)
			in.Title = "B"
			b.add(in)
			b.on(1, 5) // Monday was missed
			today := func(g goals.Goal) bool {
				return slices.ContainsFunc(g.Week, func(d goals.Day) bool { return d.Date == "2027-01-05" })
			}
			list := b.list()
			if today(list[0]) || !today(list[1]) {
				t.Fatalf("only B should be planned: %v, %v", list[0].Week, list[1].Week)
			}
			b.must(answer(b, list[1].ID))
			if a := b.list()[0]; today(a) {
				t.Fatalf("A came up today: %v", a.Week)
			}
		})
	}
}

func TestStreakWithoutAPlanNeedsOneStep(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	b.on(1, 4)
	id := b.add(input("Run"))
	b.must(b.s.SetReached(ctx, b.u, id, true))
	s, err := b.s.Streak(ctx, b.u)
	b.must(err)
	if s.ToGo != 1 || s.Kept {
		t.Fatalf("got %+v", s)
	}
}

func TestAWeekOffIsNotKeptWithoutSteps(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	b.on(1, 4)
	id := b.add(input("Run"))
	b.must(b.s.StartBreak(ctx, b.u, "2027-01-10"))
	b.must(b.s.MarkDone(ctx, b.u, id, "", "low", ""))
	b.must(b.s.UndoDone(ctx, b.u, id, ""))
	s, err := b.s.Streak(ctx, b.u)
	b.must(err)
	if s.Kept || s.Weeks != 0 {
		t.Fatalf("got %+v", s)
	}
}

func TestASmallerPlanCanKeepTheWeek(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	b.on(1, 4)
	in := input("Run")
	in.PerWeek = 7
	id := b.add(in)
	for day := 4; day <= 6; day++ {
		b.on(1, day)
		b.must(b.s.MarkDone(ctx, b.u, id, "", "low", ""))
	}
	b.on(1, 7)
	b.must(b.s.StartBreak(ctx, b.u, "2027-01-10")) // three of four days
	b.on(1, 11)
	s, err := b.s.Streak(ctx, b.u)
	b.must(err)
	if s.Weeks != 1 || !slices.Equal(s.Past, []string{"kept"}) {
		t.Fatalf("got %+v", s)
	}
}

func TestReachingAGoalKeepsItsEarlierReviews(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	b.on(1, 4)
	in := input("Run")
	in.PerWeek = 3
	id := b.add(in)
	b.on(1, 12)
	b.must(b.s.SetReached(ctx, b.u, id, true))
	r, err := b.s.Review(ctx, b.u, "week", "2027-01-10")
	b.must(err)
	if len(r.Goals) != 1 || r.Goals[0].Planned != 3 || r.Goals[0].Verdict == "reached" {
		t.Fatalf("got %+v", r.Goals)
	}
}
