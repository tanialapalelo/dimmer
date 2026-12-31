package goals_test

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"image"
	"image/jpeg"
	"image/png"
	"math"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/tanialapalelo/dimmer/internal/account"
	"github.com/tanialapalelo/dimmer/internal/goals"
	"github.com/tanialapalelo/dimmer/internal/testdb"
)

func user(t *testing.T, pool *pgxpool.Pool, tz string) string {
	t.Helper()
	a := account.New(pool, 500, time.Now)
	session, _, err := a.Join(context.Background(), "1.1.1.1", tz, "en")
	if err != nil {
		t.Fatal(err)
	}
	u, err := a.User(context.Background(), session)
	if err != nil {
		t.Fatal(err)
	}
	return u.ID
}

func input(title string) goals.Input {
	return goals.Input{Title: title, Why: "Because", StepLow: "Read", StepMedium: "Solve one", StepFull: "Solve two", PerWeek: 2}
}

func jpegBytes(t *testing.T, side int) []byte {
	t.Helper()
	var b bytes.Buffer
	if err := jpeg.Encode(&b, image.NewGray(image.Rect(0, 0, side, side)), nil); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

func TestGoalsArePrivate(t *testing.T) {
	pool := testdb.New(t)
	ctx := context.Background()
	s := goals.New(pool, time.Now)
	a, b := user(t, pool, "UTC"), user(t, pool, "UTC")
	g, err := s.Create(ctx, a, input("Mine"))
	if err != nil {
		t.Fatal(err)
	}
	if err := s.SetPhoto(ctx, a, g.ID, jpegBytes(t, 10)); err != nil {
		t.Fatal(err)
	}
	if err := s.SetPieces(ctx, a, g.ID, []goals.PieceInput{{Title: "Part"}}); err != nil {
		t.Fatal(err)
	}
	mine, err := s.List(ctx, a)
	if err != nil {
		t.Fatal(err)
	}
	_, photoErr := s.Photo(ctx, b, g.ID)
	_, updateErr := s.Update(ctx, b, g.ID, input("Stolen"))
	for name, err := range map[string]error{
		"photo": photoErr, "update": updateErr,
		"set photo": s.SetPhoto(ctx, b, g.ID, jpegBytes(t, 10)),
		"done":      s.MarkDone(ctx, b, g.ID, "", "low", ""),
		"undo":      s.UndoDone(ctx, b, g.ID, ""),
		"delete":    s.Delete(ctx, b, g.ID),
		"not today": s.NotToday(ctx, b, g.ID),
		"pieces":    s.SetPieces(ctx, b, g.ID, []goals.PieceInput{{Title: "Stolen"}}),
		"tick":      s.TickPiece(ctx, b, mine[0].Pieces[0].ID, true),
		"untick":    s.TickPiece(ctx, b, mine[0].Pieces[0].ID, false),
		"move":      s.Move(ctx, b, g.ID, time.Now().AddDate(0, 0, 2).Format(time.DateOnly)),
		"amount":    s.AddAmount(ctx, b, g.ID, goals.Amount{ID: "00000000-0000-4000-8000-000000000001", Amount: 1}),
		"date":      s.DateStep(ctx, b, mine[0].Pieces[0].ID, nil, true),
		"check in":  s.CheckIn(ctx, b, "", []goals.CheckIn{{GoalID: g.ID, Feeling: new(1)}}),
	} {
		if !errors.Is(err, goals.ErrNotFound) {
			t.Errorf("%s: got %v, want ErrNotFound", name, err)
		}
	}
	if r, err := s.Review(ctx, b, "week", ""); err != nil || len(r.Goals) != 0 {
		t.Errorf("b reviews %v, err %v", r, err)
	}
	if list, err := s.List(ctx, b); err != nil || len(list) != 0 {
		t.Errorf("b sees %v, err %v", list, err)
	}
	if err := s.MarkDone(ctx, a, "not-a-uuid", "", "low", ""); !errors.Is(err, goals.ErrNotFound) {
		t.Errorf("bad id: got %v, want ErrNotFound", err)
	}
}

func TestReorderNeedsEveryGoalOnce(t *testing.T) {
	pool := testdb.New(t)
	ctx := context.Background()
	s := goals.New(pool, time.Now)
	u, other := user(t, pool, "UTC"), user(t, pool, "UTC")
	var ids []string
	for _, title := range []string{"one", "two"} {
		g, err := s.Create(ctx, u, input(title))
		if err != nil {
			t.Fatal(err)
		}
		ids = append(ids, g.ID)
	}
	foreign, err := s.Create(ctx, other, input("theirs"))
	if err != nil {
		t.Fatal(err)
	}
	for _, bad := range [][]string{{ids[0]}, {ids[0], ids[0]}, {ids[0], foreign.ID}, {}} {
		if err := s.Reorder(ctx, u, bad); !errors.Is(err, goals.ErrOrder) {
			t.Errorf("%v: got %v, want ErrOrder", bad, err)
		}
	}
	if err := s.Reorder(ctx, u, []string{ids[1], ids[0]}); err != nil {
		t.Fatal(err)
	}
	list, err := s.List(ctx, u)
	if err != nil || list[0].Title != "two" || list[1].Title != "one" {
		t.Fatalf("got %v, err %v", list, err)
	}
}

func TestDoneTwiceCountsOnce(t *testing.T) {
	pool := testdb.New(t)
	ctx := context.Background()
	// 18:00 UTC on the 4th is already the 5th in Jakarta.
	now := time.Date(2027, 1, 4, 18, 0, 0, 0, time.UTC)
	s := goals.New(pool, func() time.Time { return now })
	u := user(t, pool, "Asia/Jakarta")
	g, err := s.Create(ctx, u, input("Run"))
	if err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if err := s.MarkDone(ctx, u, g.ID, "", "low", ""); err != nil {
			t.Fatal(err)
		}
	}
	check := func(steps int, today bool) {
		t.Helper()
		list, err := s.List(ctx, u)
		if err != nil || list[0].Steps != steps || list[0].DoneToday != today {
			t.Fatalf("got %+v, err %v, want %d steps, today %v", list, err, steps, today)
		}
	}
	check(1, true)
	now = now.Add(4 * time.Hour) // still the 5th in Jakarta
	check(1, true)
	now = now.Add(24 * time.Hour)
	check(1, false)
	if err := s.MarkDone(ctx, u, g.ID, "", "full", ""); err != nil {
		t.Fatal(err)
	}
	check(2, true)
	if err := s.UndoDone(ctx, u, g.ID, ""); err != nil {
		t.Fatal(err)
	}
	check(1, false)
	if err := s.MarkDone(ctx, u, g.ID, "", "huge", ""); err == nil {
		t.Fatal("an unknown level was saved")
	}
}

func TestPhotoMustBeSmallJPEG(t *testing.T) {
	pool := testdb.New(t)
	ctx := context.Background()
	s := goals.New(pool, time.Now)
	u := user(t, pool, "UTC")
	g, err := s.Create(ctx, u, input("Run"))
	if err != nil {
		t.Fatal(err)
	}
	var p bytes.Buffer
	if err := png.Encode(&p, image.NewGray(image.Rect(0, 0, 4, 4))); err != nil {
		t.Fatal(err)
	}
	for name, data := range map[string][]byte{"png": p.Bytes(), "text": []byte("<script>"), "huge": jpegBytes(t, 4097)} {
		if err := s.SetPhoto(ctx, u, g.ID, data); !errors.Is(err, goals.ErrPhoto) {
			t.Errorf("%s: got %v, want ErrPhoto", name, err)
		}
	}
}

func TestPhotosTogetherHaveALimit(t *testing.T) {
	pool := testdb.New(t)
	ctx := context.Background()
	s := goals.New(pool, time.Now)
	u := user(t, pool, "UTC")
	// A real JPEG with bytes behind it that a decoder ignores.
	big := append(jpegBytes(t, 8), make([]byte, goals.MaxPhotoBytes-2000)...)
	var last string
	for i := range goals.MaxPhotosBytes/len(big) + 1 {
		g, err := s.Create(ctx, u, input(fmt.Sprintf("Goal %d", i)))
		if err != nil {
			t.Fatal(err)
		}
		if err = s.SetPhoto(ctx, u, g.ID, big); err != nil {
			if last == "" || !errors.Is(err, goals.ErrPhotos) {
				t.Fatalf("photo %d: %v", i, err)
			}
			// Replacing one that is there already still works.
			if err := s.SetPhoto(ctx, u, last, big); err != nil {
				t.Fatal(err)
			}
			return
		}
		last = g.ID
	}
	t.Fatal("the photos never reached a limit")
}

func TestInputIsChecked(t *testing.T) {
	pool := testdb.New(t)
	s := goals.New(pool, time.Now)
	u := user(t, pool, "UTC")
	for field, change := range map[string]func(*goals.Input){
		"title":      func(i *goals.Input) { i.Title = "  " },
		"why":        func(i *goals.Input) { i.Why = strings.Repeat("a", 201) },
		"stepLow":    func(i *goals.Input) { i.StepLow = "" },
		"stepMedium": func(i *goals.Input) { i.StepMedium = strings.Repeat("a", 121) },
		"stepFull":   func(i *goals.Input) { i.StepFull = "bad\x00byte" },
		"line":       func(i *goals.Input) { i.Line = strings.Repeat("a", 61) },
		"perWeek":    func(i *goals.Input) { i.PerWeek = 8 },
		"deadline":   func(i *goals.Input) { i.Deadline = new("2027-02-30") },
		"target":     func(i *goals.Input) { i.Target, i.Start = new(5.0), new(5.0) },
	} {
		in := input("Run")
		change(&in)
		_, err := s.Create(context.Background(), u, in)
		var invalid *goals.InvalidError
		if !errors.As(err, &invalid) || invalid.Field != field {
			t.Errorf("%s: got %v", field, err)
		}
	}
	tiny := input("Run")
	tiny.Kind, tiny.Target = goals.Number, new(5e-324)
	if _, err := s.Create(context.Background(), u, tiny); err == nil {
		t.Error("a target nobody can see was saved")
	}
	huge := input("Run")
	huge.Target = new(math.Inf(1))
	if _, err := s.Create(context.Background(), u, huge); err == nil {
		t.Error("an endless target was saved")
	}
	if _, err := s.Create(context.Background(), u, goals.Input{Title: "Run", StepLow: "a", StepMedium: "b", StepFull: "c", PerWeek: 1}); err != nil {
		t.Errorf("a goal needs no reason, sentence, number or date: %v", err)
	}
}

func TestGoalsAreLimited(t *testing.T) {
	pool := testdb.New(t)
	s := goals.New(pool, time.Now)
	u := user(t, pool, "UTC")
	for range goals.MaxGoals {
		if _, err := s.Create(context.Background(), u, input("Run")); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := s.Create(context.Background(), u, input("Run")); !errors.Is(err, goals.ErrTooMany) {
		t.Fatalf("got %v, want ErrTooMany", err)
	}
}

func TestHistoryIsOneMonthOfOnesOwnSteps(t *testing.T) {
	pool := testdb.New(t)
	ctx := context.Background()
	var now time.Time
	s := goals.New(pool, func() time.Time { return now })
	u, other := user(t, pool, "Asia/Jakarta"), user(t, pool, "Asia/Jakarta")
	add := func(owner, title string) string {
		t.Helper()
		g, err := s.Create(ctx, owner, input(title))
		if err != nil {
			t.Fatal(err)
		}
		return g.ID
	}
	done := func(owner, id string, at time.Time) {
		t.Helper()
		now = at
		if err := s.MarkDone(ctx, owner, id, "", "low", ""); err != nil {
			t.Fatal(err)
		}
	}
	first, second, theirs := add(u, "first"), add(u, "second"), add(other, "theirs")
	done(u, first, time.Date(2026, 12, 31, 5, 0, 0, 0, time.UTC))
	done(u, second, time.Date(2026, 12, 31, 18, 0, 0, 0, time.UTC)) // already 1 January in Jakarta
	done(u, first, time.Date(2027, 1, 1, 5, 0, 0, 0, time.UTC))
	done(u, first, time.Date(2027, 1, 31, 5, 0, 0, 0, time.UTC))
	done(u, first, time.Date(2027, 2, 1, 5, 0, 0, 0, time.UTC))
	done(other, theirs, time.Date(2027, 1, 5, 5, 0, 0, 0, time.UTC))

	got, err := s.History(ctx, u, "2027-01")
	if err != nil {
		t.Fatal(err)
	}
	want := []goals.DoneStep{{GoalID: first, Date: "2027-01-01", Did: []string{}}, {GoalID: second, Date: "2027-01-01", Did: []string{}}, {GoalID: first, Date: "2027-01-31", Did: []string{}}}
	if !reflect.DeepEqual(got.Steps, want) || !got.Earlier {
		t.Errorf("January: got %+v, want %v and earlier steps", got, want)
	}
	if got, err := s.History(ctx, u, "2026-12"); err != nil || len(got.Steps) != 1 || got.Earlier {
		t.Errorf("December: got %+v, err %v, want one step and nothing earlier", got, err)
	}
	if got, err := s.History(ctx, other, "2026-12"); err != nil || got.Steps == nil || len(got.Steps) != 0 || got.Earlier {
		t.Errorf("other: got %+v, err %v, want an empty list", got, err)
	}
	for _, bad := range []string{"", "2027-13", "2027-1", "2027-01-05", "x\x00"} {
		var invalid *goals.InvalidError
		if _, err := s.History(ctx, u, bad); !errors.As(err, &invalid) || invalid.Field != "month" {
			t.Errorf("%q: got %v, want an invalid month", bad, err)
		}
	}
}
