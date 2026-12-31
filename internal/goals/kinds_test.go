package goals_test

import (
	"context"
	"errors"
	"slices"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/tanialapalelo/dimmer/internal/database"
	"github.com/tanialapalelo/dimmer/internal/goals"
	"github.com/tanialapalelo/dimmer/internal/testdb"
)

// dates are the days of a goal's open steps, "-" without one.
func (b *book) dates() []string {
	var out []string
	for _, p := range b.list()[0].Pieces {
		switch {
		case p.Heading || p.Done:
		case p.Due == nil:
			out = append(out, "-")
		default:
			out = append(out, *p.Due)
		}
	}
	return out
}

func (b *book) wantDates(why string, want ...string) {
	b.t.Helper()
	if got := b.dates(); !slices.Equal(got, want) {
		b.t.Fatalf("%s: %v, want %v", why, got, want)
	}
}

func (b *book) week() []string {
	out := []string{}
	for _, d := range b.list()[0].Week {
		if !d.Done {
			out = append(out, d.Date[8:]+d.Step)
		}
	}
	return out
}

func TestStepsHaveDates(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	in := project("Driving license")
	in.Deadline = new("2027-01-31")
	id := b.add(in)
	b.must(b.s.SetPieces(ctx, b.u, id, []goals.PieceInput{{Title: "A"}, {Title: "B"}, {Title: "C"}, {Title: "D"}}))
	b.wantDates("spread", "2027-01-01", "2027-01-11", "2027-01-21", "2027-01-31")
	if got := b.week(); !slices.Equal(got, []string{"01A"}) {
		t.Fatalf("this week: %v", got)
	}
	step := func(i int) string { return b.list()[0].Pieces[i].ID }

	b.must(b.s.DateStep(ctx, b.u, step(2), new("2027-01-15"), true))
	b.wantDates("one chosen", "2027-01-01", "2027-01-08", "2027-01-15", "2027-01-31")
	if p := b.list()[0].Pieces; !p[2].Own || p[1].Own {
		t.Fatalf("who chose: %+v", p)
	}
	b.must(b.s.DateStep(ctx, b.u, step(3), nil, true))
	b.wantDates("without a date", "2027-01-01", "2027-01-08", "2027-01-15", "-")
	b.must(b.s.DateStep(ctx, b.u, step(3), nil, false))
	b.must(b.s.DateStep(ctx, b.u, step(2), nil, false))
	b.wantDates("Dimmer chooses again", "2027-01-01", "2027-01-11", "2027-01-21", "2027-01-31")

	in.Deadline = new("2027-03-31")
	_, err := b.s.Update(ctx, b.u, id, in)
	b.must(err)
	b.wantDates("a later deadline", "2027-01-01", "2027-01-31", "2027-03-01", "2027-03-31")

	b.must(b.s.Move(ctx, b.u, id, "2027-01-05"))
	if p := b.list()[0].Pieces[0]; *p.Due != "2027-01-05" || !p.Own {
		t.Fatalf("moved: %+v", p)
	}
	for _, to := range []string{"2026-12-31", "soon", ""} {
		var invalid *goals.InvalidError
		if err := b.s.Move(ctx, b.u, id, to); !errors.As(err, &invalid) {
			t.Errorf("move to %q: %v", to, err)
		}
		if err := b.s.DateStep(ctx, b.u, step(0), &to, true); !errors.As(err, &invalid) {
			t.Errorf("date %q: %v", to, err)
		}
	}

	b.on(1, 9) // it is late now: still the next one, and it may come to today
	if g := b.list()[0]; g.Next.Title != "A" || len(g.Week) != 0 {
		t.Fatalf("late: %+v", g)
	}
	b.must(b.s.Move(ctx, b.u, id, "2027-01-09"))
	if got := b.week(); !slices.Equal(got, []string{"09A"}) {
		t.Fatalf("moved to today: %v", got)
	}
	b.must(b.s.NotToday(ctx, b.u, id))
	if p := b.list()[0].Pieces[0]; *p.Due != "2027-01-10" {
		t.Fatalf("not today: %+v", p)
	}
}

func TestFinishingAStepAndUndoingItKeepsTheDates(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	in := project("Read")
	in.Deadline = new("2027-01-31")
	id := b.add(in)
	b.must(b.s.SetPieces(ctx, b.u, id, []goals.PieceInput{{Title: "A"}, {Title: "B"}, {Title: "C"}, {Title: "D"}}))
	before := b.dates()
	b.must(b.s.MarkDone(ctx, b.u, id, "", "low", b.list()[0].Next.ID))
	b.wantDates("a low day moves nothing", before...)
	b.must(b.s.UndoDone(ctx, b.u, id, ""))
	b.must(b.s.MarkDone(ctx, b.u, id, "", "medium", b.list()[0].Next.ID))
	b.wantDates("done", before[1:]...)
	b.must(b.s.UndoDone(ctx, b.u, id, ""))
	b.wantDates("undone", before...)
}

func TestABreakMovesTheStepsInIt(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	in := project("Read")
	in.Deadline = new("2027-01-31")
	id := b.add(in)
	b.must(b.s.SetPieces(ctx, b.u, id, []goals.PieceInput{{Title: "A"}, {Title: "B", Due: new("2027-01-03"), Own: true}, {Title: "C"}}))
	b.must(b.s.StartBreak(ctx, b.u, "2027-01-07"))
	b.wantDates("in a break", "2027-01-08", "2027-01-03", "2027-01-31")
}

func TestDaysSomeoneChose(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	b.on(1, 4)
	in := input("Run")
	in.Kind, in.Days = goals.Habit, []int{5, 1, 1, 3}
	id := b.add(in)
	g := b.list()[0]
	if g.PerWeek != 3 || !slices.Equal(g.Days, []int{1, 3, 5}) || !slices.Equal(g.Usual, []int{1, 3, 5}) {
		t.Fatalf("got %+v", g)
	}
	b.must(b.s.NotToday(ctx, b.u, id))
	if got := b.week(); !slices.Equal(got, []string{"06", "08"}) {
		t.Fatalf("a chosen day is never moved by Dimmer: %v", got)
	}
	b.must(b.s.Move(ctx, b.u, id, "2027-01-05"))
	if got := b.week(); !slices.Equal(got, []string{"05", "06", "08"}) {
		t.Fatalf("moved: %v", got)
	}
	b.on(1, 5)
	b.must(b.s.Move(ctx, b.u, id, "2027-01-12"))
	if got := b.week(); !slices.Equal(got, []string{"06", "08"}) {
		t.Fatalf("to next week: %v", got)
	}
	b.on(1, 11)
	if got := b.week(); !slices.Equal(got, []string{"11", "12", "13", "15"}) {
		t.Fatalf("next week: %v", got)
	}
	in.Kind, in.Days, in.PerWeek = "", nil, 2 // an app from before kinds knows nothing about days
	_, err := b.s.Update(ctx, b.u, id, in)
	b.must(err)
	if g := b.list()[0]; !slices.Equal(g.Days, []int{1, 3, 5}) || g.Kind != goals.Habit {
		t.Fatalf("an old app changed the days: %+v", g)
	}
	in.Kind = goals.Habit
	_, err = b.s.Update(ctx, b.u, id, in)
	b.must(err)
	if g := b.list()[0]; len(g.Days) != 0 || len(g.Usual) != 2 {
		t.Fatalf("Dimmer chooses again: %+v", g)
	}
	in.Days = []int{0, 8}
	if _, err := b.s.Update(ctx, b.u, id, in); err == nil {
		t.Fatal("saved a day that isn't one")
	}
}

func TestAmounts(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	in := goals.Input{Kind: goals.Number, Title: "Save", PerWeek: 1, Start: new(5.0), Target: new(105.0), Unit: "IDR"}
	id := b.add(in)
	b.on(1, 5)
	add := func(n, day string, amount float64) error {
		return b.s.AddAmount(ctx, b.u, id, goals.Amount{ID: "00000000-0000-4000-8000-00000000000" + n, Day: day, Amount: amount})
	}
	b.must(add("1", "", 20))
	b.must(add("1", "", 20)) // the phone didn't hear the answer
	b.now = b.now.Add(time.Minute)
	b.must(add("2", "", 5))
	g := b.list()[0]
	if *g.Value != 30 || g.Added != 25 || *g.LastAmount != 5 || !g.DoneToday || g.Steps != 1 {
		t.Fatalf("added: %+v", g)
	}
	b.must(add("3", "2027-01-04", 10)) // also counts in the number of today
	if g := b.list()[0]; *g.Value != 40 || !g.Yesterday.Done || g.Added != 25 {
		t.Fatalf("yesterday: %+v", g)
	}
	b.must(b.s.UndoDone(ctx, b.u, id, ""))
	if g := b.list()[0]; *g.Value != 15 || g.DoneToday || g.Added != 0 {
		t.Fatalf("undone: %+v", g)
	}
	for _, bad := range []float64{0, -1, 1e300} {
		if add("4", "", bad) == nil {
			t.Errorf("added %v", bad)
		}
	}
	if b.s.AddAmount(ctx, b.u, id, goals.Amount{ID: "x", Amount: 1}) == nil || add("4", "2027-01-02", 1) == nil {
		t.Error("added without an ID, or to an old day")
	}

	debt := b.add(goals.Input{Kind: goals.Number, Title: "Debt", PerWeek: 1, Start: new(100.0), Target: new(0.0)})
	b.must(b.s.AddAmount(ctx, b.u, debt, goals.Amount{ID: "00000000-0000-4000-8000-000000000009", Amount: 30}))
	if g := b.list()[1]; *g.Value != 70 {
		t.Fatalf("a debt grew: %v", *g.Value)
	}
	habit := b.add(input("Run"))
	if b.s.AddAmount(ctx, b.u, habit, goals.Amount{ID: "00000000-0000-4000-8000-000000000008", Amount: 30}) == nil {
		t.Error("added to a goal without a number")
	}
}

func TestEachKindAsksForWhatItNeeds(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	for field, in := range map[string]goals.Input{
		"kind":    {Kind: "wish", Title: "A", PerWeek: 1},
		"stepLow": {Kind: goals.Habit, Title: "A", PerWeek: 1},
		"target":  {Kind: goals.Number, Title: "A", PerWeek: 1},
	} {
		var invalid *goals.InvalidError
		if _, err := b.s.Create(ctx, b.u, in); !errors.As(err, &invalid) || invalid.Field != field {
			t.Errorf("%s: got %v", field, err)
		}
	}
	id := b.add(goals.Input{Kind: goals.Number, Title: "Save", PerWeek: 1, Target: new(10.0)})
	b.must(b.s.SetPieces(ctx, b.u, id, []goals.PieceInput{{Title: "One"}}))
	_, err := b.s.Update(ctx, b.u, id, project("Save"))
	b.must(err)
	if g := b.list()[0]; g.Target != nil || g.Next == nil || g.Next.Due == nil {
		t.Fatalf("a number became steps: %+v", g)
	}
}

func TestWeeksBetweenDatesBreakNoStreak(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	b.on(1, 4)
	id := b.add(project("Move house"))
	b.must(b.s.SetPieces(ctx, b.u, id, []goals.PieceInput{{Title: "A"}, {Title: "B", Due: new("2027-02-10"), Own: true}}))
	b.must(b.s.TickPiece(ctx, b.u, b.list()[0].Next.ID, true))
	b.on(2, 9)
	s, err := b.s.Streak(ctx, b.u)
	b.must(err)
	if s.Weeks != 1 || s.ToGo != 1 || slices.Contains(s.Past, "quiet") {
		t.Fatalf("got %+v", s)
	}
	b.on(2, 22) // the week of 8 February was missed, and the one after had nothing
	if s, err := b.s.Streak(ctx, b.u); err != nil || !slices.Contains(s.Past, "quiet") {
		t.Fatalf("got %+v, %v", s, err)
	}
}

// Steps in parts become one list with headings, and nothing that was done is lost.
func TestMigrationKeepsStepsInParts(t *testing.T) {
	pool := testdb.New(t)
	ctx := context.Background()
	run := func(sql string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	run("DROP SCHEMA public CASCADE")
	run("CREATE SCHEMA public")
	files, err := database.Files.ReadDir("migrations")
	if err != nil {
		t.Fatal(err)
	}
	last := ""
	for _, f := range files {
		sql, err := database.Files.ReadFile("migrations/" + f.Name())
		if err != nil {
			t.Fatal(err)
		}
		if f.Name() > "0010" {
			last = string(sql)
			break
		}
		run(string(sql))
	}
	run(`INSERT INTO users (id, restore_hash, timezone) VALUES ('00000000-0000-4000-8000-0000000000aa', 'x', 'UTC')`)
	for i, g := range []string{"parts", "finished", "saving", "habit"} {
		run("INSERT INTO goals (id, user_id, title, why, step_low, step_medium, step_full, per_week, position, target_value, start_value) VALUES (md5($1)::uuid, '00000000-0000-4000-8000-0000000000aa', $1, '', 'l', 'm', 'f', 3, $2, CASE $1 WHEN 'saving' THEN 100 END, CASE $1 WHEN 'saving' THEN 0 END)", g, i)
	}
	piece := func(goal, title, parent string, position int, done bool) {
		run(`INSERT INTO pieces (id, goal_id, title, parent_id, position, done_on) VALUES (md5($2)::uuid, md5($1)::uuid, $2, CASE WHEN $3 <> '' THEN md5($3)::uuid END, $4, CASE WHEN $5 THEN date '2027-01-02' END)`, goal, title, parent, position, done)
	}
	piece("parts", "Learn", "", 1, false)
	piece("parts", "Race", "", 2, false)
	piece("parts", "Rest", "", 3, true)
	piece("parts", "Two", "Learn", 2, false)
	piece("parts", "One", "Learn", 1, true)
	piece("finished", "Only", "", 1, true)
	piece("saving", "Open an account", "", 1, false)
	run(last)

	rows, _ := pool.Query(ctx, `SELECT g.kind || ' ' || p.position || ' ' || p.title || CASE WHEN p.heading THEN ' #' ELSE '' END || CASE WHEN p.done_on IS NULL THEN '' ELSE ' done' END
		FROM goals g LEFT JOIN pieces p ON p.goal_id = g.id WHERE p.id IS NOT NULL ORDER BY g.position, p.position`)
	got, err := pgx.CollectRows(rows, pgx.RowTo[string])
	want := []string{"project 1 Learn #", "project 2 One done", "project 3 Two", "project 4 Race", "project 5 Rest done", "habit 1 Only done", "number 1 Open an account"}
	if err != nil || !slices.Equal(got, want) {
		t.Fatalf("got %q, %v", got, err)
	}
	s := goals.New(pool, func() time.Time { return time.Date(2027, 1, 3, 9, 0, 0, 0, time.UTC) })
	for range 2 { // every start of the server
		if err := s.DateSteps(ctx); err != nil {
			t.Fatal(err)
		}
	}
	list, err := s.List(ctx, "00000000-0000-4000-8000-0000000000aa")
	if err != nil || len(list) != 4 || list[0].Next.Title != "Two" || list[0].Next.Due == nil || list[3].Kind != goals.Habit {
		t.Fatalf("got %+v, %v", list, err)
	}
}
