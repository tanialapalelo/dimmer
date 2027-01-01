package goals_test

import (
	"context"
	"errors"
	"fmt"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/tanialapalelo/dimmer/internal/goals"
	"github.com/tanialapalelo/dimmer/internal/testdb"
)

func photoID(n int) string { return fmt.Sprintf("00000000-0000-4000-8000-%012d", n) }

func TestBoardIsArrangedAndPrivate(t *testing.T) {
	pool := testdb.New(t)
	ctx := context.Background()
	s := goals.New(pool, time.Now)
	a, b := user(t, pool, "UTC"), user(t, pool, "UTC")

	if board, err := s.Board(ctx, a); err != nil || board.Pins != nil || len(board.Photos) != 0 {
		t.Fatalf("a new board: %+v, %v", board, err)
	}
	photo := jpegBytes(t, 10)
	for range 2 { // the second time, after a lost answer, changes nothing
		if err := s.AddBoardPhoto(ctx, a, photoID(1), photo); err != nil {
			t.Fatal(err)
		}
	}
	pins := []goals.Pin{{ID: "own-" + photoID(1), Height: 1.2, Text: "Aku bisa, pelan-pelan ♡"}, {ID: "fill-3", Height: 1.65, Photo: "peony", Off: true}}
	if err := s.ArrangeBoard(ctx, a, pins); err != nil {
		t.Fatal(err)
	}
	board, err := s.Board(ctx, a)
	if err != nil || !reflect.DeepEqual(board, goals.Board{Pins: pins, Photos: []string{photoID(1)}}) {
		t.Fatalf("got %+v, %v", board, err)
	}

	if other, err := s.Board(ctx, b); err != nil || other.Pins != nil || len(other.Photos) != 0 {
		t.Errorf("a stranger sees %+v, %v", other, err)
	}
	if _, err := s.BoardPhoto(ctx, b, photoID(1)); !errors.Is(err, goals.ErrNotFound) {
		t.Errorf("a stranger reads the photo: %v", err)
	}
	if err := s.DeleteBoardPhoto(ctx, b, photoID(1)); !errors.Is(err, goals.ErrNotFound) {
		t.Errorf("a stranger deletes the photo: %v", err)
	}
	// Someone else's ID is no obstacle, and doesn't touch their photo.
	if err := s.AddBoardPhoto(ctx, b, photoID(1), jpegBytes(t, 20)); err != nil {
		t.Error(err)
	}
	if got, err := s.BoardPhoto(ctx, a, photoID(1)); err != nil || string(got) != string(photo) {
		t.Errorf("the photo changed: %v", err)
	}

	if err := s.DeleteBoardPhoto(ctx, a, photoID(1)); err != nil {
		t.Error(err)
	}
	if err := s.ArrangeBoard(ctx, a, nil); err != nil {
		t.Error(err)
	}
	if board, err := s.Board(ctx, a); err != nil || board.Pins != nil || len(board.Photos) != 0 {
		t.Errorf("after going back: %+v, %v", board, err)
	}
}

func TestBoardLimits(t *testing.T) {
	pool := testdb.New(t)
	ctx := context.Background()
	s := goals.New(pool, time.Now)
	u := user(t, pool, "UTC")

	many := make([]goals.Pin, 201)
	for i := range many {
		many[i] = goals.Pin{ID: fmt.Sprintf("fill-%d", i), Height: 1}
	}
	for name, pins := range map[string][]goals.Pin{
		"too many":       many,
		"twice":          {{ID: "fill-1", Height: 1}, {ID: "fill-1", Height: 1}},
		"unknown kind":   {{ID: "script-1", Height: 1}},
		"strange ID":     {{ID: "own-<b>", Height: 1}},
		"strange photo":  {{ID: "fill-1", Height: 1, Photo: "../../secret"}},
		"endless height": {{ID: "fill-1", Height: 1000}},
		"endless words":  {{ID: "fill-1", Height: 1, Text: strings.Repeat("é", 61)}},
		"strange words":  {{ID: "fill-1", Height: 1, Text: "a\nb"}},
		"no height":      {{ID: "fill-1"}},
	} {
		if err := s.ArrangeBoard(ctx, u, pins); !errors.Is(err, goals.ErrPins) {
			t.Errorf("%s: got %v, want ErrPins", name, err)
		}
	}

	if err := s.AddBoardPhoto(ctx, u, photoID(0), []byte("<svg onload=alert(1)>")); !errors.Is(err, goals.ErrPhoto) {
		t.Errorf("not a photo: %v", err)
	}
	if err := s.AddBoardPhoto(ctx, u, "no-uuid", jpegBytes(t, 10)); !errors.Is(err, goals.ErrNotFound) {
		t.Errorf("not an ID: %v", err)
	}
	for i := range goals.MaxBoardPhotos {
		if err := s.AddBoardPhoto(ctx, u, photoID(i), jpegBytes(t, 10)); err != nil {
			t.Fatal(err)
		}
	}
	if err := s.AddBoardPhoto(ctx, u, photoID(99), jpegBytes(t, 10)); !errors.Is(err, goals.ErrBoardPhotos) {
		t.Errorf("one too many: %v", err)
	}

	// Photos of goals and of the board share one budget.
	if _, err := pool.Exec(ctx, "UPDATE board_photos SET photo = convert_to(repeat('x', $1), 'UTF8') WHERE user_id = $2 AND id = $3", goals.MaxPhotosBytes, u, photoID(1)); err != nil {
		t.Fatal(err)
	}
	g, err := s.Create(ctx, u, input("Run"))
	if err != nil {
		t.Fatal(err)
	}
	if err := s.SetPhoto(ctx, u, g.ID, jpegBytes(t, 10)); !errors.Is(err, goals.ErrPhotos) {
		t.Errorf("over the budget: %v", err)
	}
}

func TestPhotosOfEveryoneShareOneLimit(t *testing.T) {
	pool := testdb.New(t)
	ctx := context.Background()
	s := goals.New(pool, time.Now)
	first, second := user(t, pool, "UTC"), user(t, pool, "UTC")
	photo := jpegBytes(t, 10)
	s.AllPhotos = int64(2 * len(photo))
	g, err := s.Create(ctx, first, input("Run"))
	if err != nil {
		t.Fatal(err)
	}
	if err := errors.Join(s.SetPhoto(ctx, first, g.ID, photo), s.AddBoardPhoto(ctx, first, photoID(1), photo)); err != nil {
		t.Fatal(err)
	}
	if err := s.AddBoardPhoto(ctx, second, photoID(2), photo); !errors.Is(err, goals.ErrPhotosFull) {
		t.Errorf("no room left: %v", err)
	}
	// Changing a photo takes no more room, and deleting one makes room.
	if err := errors.Join(s.SetPhoto(ctx, first, g.ID, photo), s.DeleteBoardPhoto(ctx, first, photoID(1)), s.AddBoardPhoto(ctx, second, photoID(2), photo)); err != nil {
		t.Error(err)
	}
}

func TestAGoalThatRests(t *testing.T) {
	pool := testdb.New(t)
	ctx := context.Background()
	monday := time.Date(2027, 1, 4, 9, 0, 0, 0, time.UTC)
	s := goals.New(pool, func() time.Time { return monday })
	u := user(t, pool, "UTC")
	for i, perWeek := range []int{0, 7, 7, 7, 7} {
		in := input(fmt.Sprint(i))
		in.PerWeek = perWeek
		if _, err := s.Create(ctx, u, in); err != nil {
			t.Fatal(err)
		}
	}
	list, err := s.List(ctx, u)
	if err != nil {
		t.Fatal(err)
	}
	review, err := s.Review(ctx, u, "week", "")
	if err != nil {
		t.Fatal(err)
	}
	for i, g := range list {
		if rests := i == 0; rests != (len(g.Week) == 0) || rests != (review.Goals[i].Planned == 0) {
			t.Errorf("goal %d: %d days, %d planned", i, len(g.Week), review.Goals[i].Planned)
		}
	}
}
