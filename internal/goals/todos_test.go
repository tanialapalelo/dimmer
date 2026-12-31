package goals_test

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/tanialapalelo/dimmer/internal/goals"
	"github.com/tanialapalelo/dimmer/internal/testdb"
)

func todoID(n int) string { return fmt.Sprintf("22222222-2222-4222-8222-%012d", n) }

func TestTodosStayUntilTheyAreDone(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	goal := b.add(input("Run"))
	todos := func(want int) []goals.Todo {
		t.Helper()
		list, err := b.s.Todos(ctx, b.u)
		b.must(err)
		if len(list) != want {
			t.Fatalf("got %+v, want %d", list, want)
		}
		return list
	}
	b.must(b.s.AddTodo(ctx, b.u, goals.Todo{ID: todoID(1), Title: "  Buy socks "}))
	b.must(b.s.AddTodo(ctx, b.u, goals.Todo{ID: todoID(1), Title: " Buy shoes ", GoalID: &goal})) // changed, then tried again
	b.must(b.s.AddTodo(ctx, b.u, goals.Todo{ID: todoID(2), Title: "Call mom"}))
	if l := todos(2); l[0].Title != "Buy shoes" || *l[0].GoalID != goal || l[1].GoalID != nil || l[0].Done {
		t.Fatalf("got %+v", l)
	}
	b.on(1, 2)
	b.must(b.s.TickTodo(ctx, b.u, todoID(1), true))
	if l := todos(2); !l[0].Done {
		t.Fatalf("got %+v", l)
	}
	if g := b.list()[0]; g.DoneToday || g.Steps != 0 {
		t.Fatalf("a to-do counted as the step: %+v", g)
	}
	b.on(1, 3)
	if l := todos(1); l[0].Title != "Call mom" { // yesterday's is gone, the open one stays
		t.Fatalf("got %+v", l)
	}
	b.must(b.s.TickTodo(ctx, b.u, todoID(2), true))
	b.must(b.s.TickTodo(ctx, b.u, todoID(2), false))
	if todos(1)[0].Done {
		t.Fatal("still done")
	}
	b.must(b.s.TickTodo(ctx, b.u, todoID(1), false))
	b.must(b.s.Delete(ctx, b.u, goal))
	if todos(2)[0].GoalID != nil {
		t.Fatal("the to-do went with its goal, or still points at it")
	}
	b.must(b.s.DeleteTodo(ctx, b.u, todoID(2)))
	todos(1)
}

func TestTodosAreCheckedAndPrivate(t *testing.T) {
	b, other := newBook(t), newBook(t)
	ctx := context.Background()
	b.must(b.s.AddTodo(ctx, b.u, goals.Todo{ID: todoID(1), Title: "Mine"}))
	goal := b.add(input("Mine"))
	stranger := b.stranger()
	for name, err := range map[string]error{
		"tick":   b.s.TickTodo(ctx, stranger, todoID(1), true),
		"delete": b.s.DeleteTodo(ctx, stranger, todoID(1)),
		"goal":   b.s.AddTodo(ctx, stranger, goals.Todo{ID: todoID(9), Title: "Theirs", GoalID: &goal}),
		"no id":  b.s.TickTodo(ctx, b.u, "x", true),
	} {
		if !errors.Is(err, goals.ErrNotFound) {
			t.Errorf("%s: got %v, want ErrNotFound", name, err)
		}
	}
	if list, err := b.s.Todos(ctx, stranger); err != nil || len(list) != 0 {
		t.Errorf("a stranger sees %v, err %v", list, err)
	}
	for _, bad := range []goals.Todo{{ID: "x", Title: "A"}, {ID: todoID(3), Title: " "}} {
		if other.s.AddTodo(ctx, other.u, bad) == nil {
			t.Errorf("saved %+v", bad)
		}
	}
	for i := 2; i <= goals.MaxTodos; i++ {
		b.must(b.s.AddTodo(ctx, b.u, goals.Todo{ID: todoID(i), Title: "More"}))
	}
	if err := b.s.AddTodo(ctx, b.u, goals.Todo{ID: todoID(500), Title: "Too many"}); !errors.Is(err, goals.ErrTooManyTodos) {
		t.Errorf("got %v", err)
	}
}

func TestTodayKeepsTheNameOfTheFinishedStep(t *testing.T) {
	b := newBook(t)
	ctx := context.Background()
	id := b.add(project("Run"))
	b.must(b.s.SetPieces(ctx, b.u, id, []goals.PieceInput{{Title: "One"}, {Title: "Two"}}))
	b.must(b.s.MarkDone(ctx, b.u, id, "", "medium", b.list()[0].Next.ID))
	if g := b.list()[0]; g.DoneStep != "One" || g.Next.Title != "Two" {
		t.Fatalf("got %q", g.DoneStep)
	}
	b.must(b.s.UndoDone(ctx, b.u, id, ""))
	b.must(b.s.MarkDone(ctx, b.u, id, "", "low", b.list()[0].Next.ID))
	if g := b.list()[0]; g.DoneStep != "One" || g.DoneLevel != "low" || g.Pieces[0].Done {
		t.Fatalf("got %q", g.DoneStep)
	}
}

func TestAScriptCannotAddTodosWithoutEnd(t *testing.T) {
	pool := testdb.New(t)
	ctx := context.Background()
	now := time.Now()
	s := goals.New(pool, func() time.Time { return now })
	u := user(t, pool, "UTC")
	if _, err := pool.Exec(ctx, "INSERT INTO todos (id, user_id, title, created_at, done_on) SELECT gen_random_uuid(), $1, 'x', $2::timestamptz, $2::timestamptz::date FROM generate_series(1, $3)", u, now, goals.MaxTodosADay); err != nil {
		t.Fatal(err)
	}
	one := goals.Todo{ID: "00000000-0000-0000-0000-000000000009", Title: "One more"}
	if err := s.AddTodo(ctx, u, one); !errors.Is(err, goals.ErrTooManyTodos) {
		t.Fatalf("got %v, want ErrTooManyTodos", err)
	}
	now = now.Add(25 * time.Hour)
	if err := s.AddTodo(ctx, u, one); err != nil {
		t.Fatal(err)
	}
}
