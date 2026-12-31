package goals_test

import (
	"context"
	"errors"
	"math"
	"slices"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/tanialapalelo/dimmer/internal/database"
	"github.com/tanialapalelo/dimmer/internal/goals"
	"github.com/tanialapalelo/dimmer/internal/testdb"
)

// book is one person's goals with a clock that can be set.
type book struct {
	t   *testing.T
	db  *pgxpool.Pool
	s   *goals.Service
	u   string
	now time.Time
}

func newBook(t *testing.T) *book {
	b := &book{t: t}
	pool := testdb.New(t)
	b.db = pool
	b.s = goals.New(pool, func() time.Time { return b.now })
	b.u = user(t, pool, "UTC")
	b.on(1, 1)
	return b
}

// stranger is someone else in the same database.
func (b *book) stranger() string { return user(b.t, b.db, "UTC") }

func (b *book) on(month time.Month, day int) {
	b.now = time.Date(2027, month, day, 9, 0, 0, 0, time.UTC)
}

func (b *book) must(err error) {
	b.t.Helper()
	if err != nil {
		b.t.Fatal(err)
	}
}

func (b *book) add(in goals.Input) string {
	b.t.Helper()
	g, err := b.s.Create(context.Background(), b.u, in)
	b.must(err)
	return g.ID
}

// project is a goal with steps to finish.
func project(title string) goals.Input {
	return goals.Input{Kind: goals.Project, Title: title, PerWeek: 3}
}

func (b *book) value(id string, v float64) {
	b.t.Helper()
	b.must(b.s.CheckIn(context.Background(), b.u, "", []goals.CheckIn{{GoalID: id, Value: &v}}))
}

func (b *book) list() []goals.Goal {
	b.t.Helper()
	list, err := b.s.List(context.Background(), b.u)
	b.must(err)
	return list
}

func (b *book) review(period, at string) goals.Review {
	b.t.Helper()
	r, err := b.s.Review(context.Background(), b.u, period, at)
	b.must(err)
	return r
}

func TestReviewOfANumber(t *testing.T) {
	b := newBook(t)
	in := input("Lose weight") // a number that has to go down
	in.Start, in.Target, in.Deadline = new(70.0), new(60.0), new("2027-12-31")
	id := b.add(in)
	if g := b.review("month", "").Goals[0]; g.Verdict != "unknown" || *g.Value != 70 {
		t.Errorf("before any check-in: %+v", g)
	}
	b.on(1, 20)
	b.value(id, 71)
	b.value(id, 69) // a correction on the same day
	b.on(2, 10)
	b.value(id, 69.5)

	jan, feb, year := b.review("month", "2027-01-31").Goals[0], b.review("month", "").Goals[0], b.review("year", "").Goals[0]
	if jan.Verdict != "closer" || *jan.Change != -1 || math.Abs(*jan.After-0.1) > 1e-9 || jan.Pace != "on" {
		t.Errorf("January: %+v", jan)
	}
	if feb.Verdict != "further" || *feb.Change != 0.5 || feb.Pace != "behind" {
		t.Errorf("February: %+v", feb)
	}
	if year.Verdict != "closer" || *year.Value != 69.5 {
		t.Errorf("year: %+v", year)
	}
	b.on(2, 17)
	b.value(id, 69.5)
	if g := b.review("week", "").Goals[0]; g.Verdict != "still" {
		t.Errorf("same number again: %+v", g)
	}
}

func TestReviewOfPiecesAndFeelings(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	pieces, feeling := b.add(project("Pieces")), b.add(input("Feeling"))
	b.must(b.s.SetPieces(ctx, b.u, pieces, []goals.PieceInput{{Title: "A", Heading: true}, {Title: "A1"}, {Title: "A2"}, {Title: "B"}, {Title: "C"}}))
	b.on(1, 5)
	first := b.list()[0].Next
	b.must(b.s.MarkDone(ctx, b.u, pieces, "", "medium", first.ID))
	b.must(b.s.CheckIn(ctx, b.u, "", []goals.CheckIn{{GoalID: feeling, Feeling: new(-1)}}))
	r := b.review("week", "")
	if g := r.Goals[0]; g.Verdict != "closer" || *g.Before != 0 || *g.After != 0.25 || g.Done != 1 || g.Planned != 1 || g.Pace != "" {
		t.Errorf("pieces: %+v", g)
	}
	if g := r.Goals[1]; g.Verdict != "further" || g.After != nil {
		t.Errorf("feeling: %+v", g)
	}
	b.on(1, 17)
	r = b.review("week", "")
	if r.Goals[0].Verdict != "still" || r.Goals[1].Verdict != "still" {
		t.Errorf("a quiet week: %+v", r.Goals)
	}
	if !r.Earlier || r.Later || b.review("week", "2027-01-05").Later != true {
		t.Errorf("wrong neighbors: %+v", r)
	}
	if b.review("week", "2027-01-01").Earlier {
		t.Error("offers a week before the first goal")
	}
}

func TestAdviceProtectsPriorities(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	first, second := b.add(input("First")), b.add(input("Second"))
	b.on(1, 5)
	b.must(b.s.MarkDone(ctx, b.u, second, "", "low", ""))
	b.on(1, 7)
	if a := b.review("week", "").Advice; a != nil {
		t.Fatalf("got %+v while every step still has a day", a)
	}
	b.on(1, 10)
	if a := b.review("week", "").Advice; a == nil || a.GoalID != first || a.OtherID != second {
		t.Fatalf("got %+v, want advice about the first goal", a)
	}
	for _, day := range []int{9, 10} {
		b.on(1, day)
		b.must(b.s.MarkDone(ctx, b.u, first, "", "low", ""))
	}
	if a := b.review("week", "").Advice; a != nil {
		t.Fatalf("got %+v, want none", a)
	}
}

func TestWaitingGoalsOweNothing(t *testing.T) {
	b := newBook(t)
	for _, title := range []string{"A", "B", "C", "D"} {
		in := input(title)
		if title == "D" {
			in.PerWeek = 0 // it rests
		}
		b.add(in)
	}
	b.on(1, 6)
	r := b.review("week", "")
	if r.Goals[2].Planned == 0 || r.Goals[3].Planned != 0 {
		t.Fatalf("got %+v", r.Goals)
	}
}

func TestPiecesStayDoneWhenMoved(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	id := b.add(project("Run"))
	set := func(p ...goals.PieceInput) { t.Helper(); b.must(b.s.SetPieces(ctx, b.u, id, p)) }
	step := func(title string) goals.PieceInput { return goals.PieceInput{Title: title} }
	head := func(title string) goals.PieceInput { return goals.PieceInput{Title: title, Heading: true} }
	set(head("Lern"), step("One"), step("Two"), step("Race"))
	for _, p := range b.list()[0].Pieces[1:3] {
		b.must(b.s.TickPiece(ctx, b.u, p.ID, true))
	}
	done := func(want ...string) {
		t.Helper()
		var got []string
		for _, p := range b.list()[0].Pieces {
			if p.Done {
				got = append(got, p.Title)
			}
		}
		if !slices.Equal(got, want) {
			t.Fatalf("done: %q, want %q", got, want)
		}
	}
	set(head("Learn"), step("One"), step("Two"), step("Race"), step("Rest")) // a typo and a new one at once
	done("One", "Two")
	set(step("Two"), head("Learn"), step("One"), step("Race"))
	done("Two", "One")
	set(step("Two"), step("Race"))
	done("Two")
	if err := b.s.TickPiece(ctx, b.u, b.stranger(), true); !errors.Is(err, goals.ErrNotFound) {
		t.Fatalf("ticked something else: %v", err)
	}
	set(head("Learn"), step("Race"))
	if err := b.s.TickPiece(ctx, b.u, b.list()[0].Pieces[0].ID, true); !errors.Is(err, goals.ErrNotFound) {
		t.Fatalf("ticked a heading: %v", err)
	}
}

func TestUntickingLeavesTheDayToAnotherPiece(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	id := b.add(project("Run"))
	b.must(b.s.SetPieces(ctx, b.u, id, []goals.PieceInput{{Title: "One"}, {Title: "Two"}}))
	one, two := b.list()[0].Pieces[0].ID, b.list()[0].Pieces[1].ID
	b.must(b.s.TickPiece(ctx, b.u, one, true))
	b.must(b.s.TickPiece(ctx, b.u, two, true))
	b.must(b.s.TickPiece(ctx, b.u, one, false))
	if g := b.list()[0]; !g.DoneToday || g.Steps != 1 || g.Pieces[0].Done {
		t.Fatalf("got %+v", g)
	}
	b.must(b.s.TickPiece(ctx, b.u, two, false))
	if g := b.list()[0]; g.DoneToday {
		t.Fatalf("got %+v", g)
	}
}

func TestCreatingTwiceMakesOneGoal(t *testing.T) {
	b := newBook(t)
	in := input("Run")
	in.Key = "11111111-1111-4111-8111-111111111111"
	b.add(in)
	in.Title = "Run far"
	if id := b.add(in); id != in.Key || len(b.list()) != 1 || b.list()[0].Title != "Run far" {
		t.Fatalf("got %+v", b.list())
	}
	in.Key = "nonsense"
	if _, err := b.s.Create(context.Background(), b.u, in); err == nil {
		t.Fatal("saved a bad key")
	}
}

func TestPiecesStayDoneWhenRewritten(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	id := b.add(project("Run"))
	set := func(p ...goals.PieceInput) { t.Helper(); b.must(b.s.SetPieces(ctx, b.u, id, p)) }
	step := func(id, title string) goals.PieceInput { return goals.PieceInput{ID: id, Title: title} }
	set(step("", "One"), step("", "Two"), step("", "Race"))
	one, race := b.list()[0].Pieces[0].ID, b.list()[0].Pieces[2].ID
	b.must(b.s.TickPiece(ctx, b.u, one, true))
	if g := b.list()[0]; g.Next.Title != "Two" || !g.DoneToday || g.Steps != 1 {
		t.Fatalf("after ticking: %+v", g)
	}
	set(step("", "Two"), step("", "Three"), step("", "One"), step(race, "The race"))
	if p := b.list()[0].Pieces; p[0].Done || !p[2].Done || p[3].ID != race || p[3].Title != "The race" {
		t.Fatalf("moved: %+v", p)
	}
	set(step(one, "One!"), step("not an id", "Two"))
	if p := b.list()[0].Pieces; !p[0].Done || p[0].Title != "One!" {
		t.Fatalf("reworded: %+v", p)
	}
	b.must(b.s.TickPiece(ctx, b.u, one, false))
	if g := b.list()[0]; g.DoneToday || g.Pieces[0].Done {
		t.Fatalf("after unticking: %+v", g)
	}
	set()
	if g := b.list()[0]; len(g.Pieces) != 0 || g.Next != nil {
		t.Fatalf("cleared: %+v", g)
	}
	if err := b.s.SetPieces(ctx, b.u, id, make([]goals.PieceInput, 61)); err == nil {
		t.Fatal("empty pieces were saved")
	}
}

func TestUndoOpensThePieceAgain(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	id := b.add(project("Run"))
	b.must(b.s.SetPieces(ctx, b.u, id, []goals.PieceInput{{Title: "One"}, {Title: "Two"}}))
	one := b.list()[0].Next.ID
	b.must(b.s.MarkDone(ctx, b.u, id, "", "low", one))
	if b.list()[0].Pieces[0].Done {
		t.Fatal("a low step finished the piece")
	}
	b.must(b.s.UndoDone(ctx, b.u, id, ""))
	b.must(b.s.MarkDone(ctx, b.u, id, "", "full", one))
	if g := b.list()[0]; !g.Pieces[0].Done || g.Next.Title != "Two" {
		t.Fatalf("done: %+v", g)
	}
	b.must(b.s.UndoDone(ctx, b.u, id, ""))
	if g := b.list()[0]; g.Pieces[0].Done || g.DoneToday {
		t.Fatalf("undone: %+v", g)
	}
}

// A board from the first version keeps its goals, how often they come and the time.
func TestMigrationKeepsAnEarlierBoard(t *testing.T) {
	pool := testdb.New(t)
	ctx := context.Background()
	run := func(sql string) {
		t.Helper()
		if _, err := pool.Exec(ctx, sql); err != nil {
			t.Fatal(err)
		}
	}
	run("DROP SCHEMA public CASCADE; CREATE SCHEMA public")
	first, err := database.Files.ReadFile("migrations/0001_init.sql")
	if err != nil {
		t.Fatal(err)
	}
	run(string(first))
	run("CREATE TABLE schema_migrations (version integer PRIMARY KEY, name text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now()); INSERT INTO schema_migrations (version, name) VALUES (1, 'init')")
	run(`INSERT INTO users (id, restore_hash, timezone) VALUES ('00000000-0000-0000-0000-000000000001', 'x', 'UTC')`)
	run(`INSERT INTO goals (user_id, title, why, step_low, step_medium, step_full, days, remind_at, position)
		VALUES ('00000000-0000-0000-0000-000000000001', 'Run', 'w', 'l', 'm', 'f', '{1,3,5}', '06:15', 1), ('00000000-0000-0000-0000-000000000001', 'Read', 'w', 'l', 'm', 'f', '{2}', '20:00', 2)`)
	if err := database.Migrate(ctx, pool); err != nil {
		t.Fatal(err)
	}
	rows, _ := pool.Query(ctx, "SELECT g.per_week || ' ' || u.remind_at FROM goals g JOIN users u ON u.id = g.user_id ORDER BY g.position")
	got, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil || len(got) != 2 || got[0] != "3 06:15" || got[1] != "1 06:15" {
		t.Fatalf("got %v, err %v", got, err)
	}
}

// Ticks say enough about a habit: nobody has to fill in how it went.
func TestReviewOfAHabitByItsTicks(t *testing.T) {
	b := newBook(t)
	id := b.add(input("Run"))
	if g := b.review("week", "").Goals[0]; g.Verdict != "unknown" {
		t.Errorf("before any day passed: %+v", g)
	}
	b.on(1, 5)
	b.must(b.s.MarkDone(context.Background(), b.u, id, "", "low", ""))
	for _, period := range []string{"week", "month"} {
		if g := b.review(period, "").Goals[0]; g.Verdict != "going" || g.Done != 1 {
			t.Errorf("%s with a step: %+v", period, g)
		}
	}
}

func TestAProjectBetweenTwoStepsIsOnPlan(t *testing.T) {
	b := newBook(t)
	in := project("Trip")
	in.Deadline = new("2027-07-01")
	id := b.add(in)
	b.must(b.s.SetPieces(context.Background(), b.u, id, []goals.PieceInput{{Title: "Pick the place"}, {Title: "Book"}, {Title: "Pack"}}))
	verdict := func() string {
		t.Helper()
		r, err := b.s.Review(context.Background(), b.u, "week", "")
		b.must(err)
		return r.Goals[0].Verdict
	}
	b.on(1, 13)
	if got := verdict(); got == "onplan" {
		t.Fatal("the first step is late, and that is not on plan")
	}
	list, err := b.s.List(context.Background(), b.u)
	b.must(err)
	b.must(b.s.MarkDone(context.Background(), b.u, id, "", "medium", list[0].Pieces[0].ID))
	b.on(1, 20)
	if got := verdict(); got != "onplan" {
		t.Fatalf("no step has its date this week: %s", got)
	}
}
