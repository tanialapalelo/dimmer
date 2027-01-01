package goals

import (
	"context"
	"encoding/json"
	"errors"
	"regexp"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
)

const (
	// MaxBoardPhotos is how many photos of their own someone can add to the board.
	MaxBoardPhotos = 30
	// maxPins leaves room for everything a full board can hold.
	maxPins = 200
)

// Errors a handler turns into an answer.
var (
	ErrPins        = errors.New("goals: unusable board")
	ErrBoardPhotos = errors.New("goals: too many photos on the board")
)

// Pin is one thing on a board that someone arranged. The app knows what an ID
// stands for; one that it doesn't know is left out there.
type Pin struct {
	ID     string  `json:"id"`              // "photo-" and the goal's ID, for example
	Height float64 `json:"height"`          // as a part of its width
	Photo  string  `json:"photo,omitempty"` // the name of a ready-made photo
	Text   string  `json:"text,omitempty"`  // words on a photo
	Off    bool    `json:"off,omitempty"`   // taken off the board, and can be put back
}

// Board is how someone arranged their board, and the photos they added to it.
type Board struct {
	Pins   []Pin    `json:"pins"`   // in order; nil when Dimmer arranges it
	Photos []string `json:"photos"` // their IDs, oldest first
}

var (
	pinID     = regexp.MustCompile(`^(say|photo|way|words|fill|own)-[0-9a-z-]{1,40}$`)
	photoName = regexp.MustCompile(`^[a-z0-9-]{0,30}$`)
)

// Board returns the user's board.
func (s *Service) Board(ctx context.Context, userID string) (Board, error) {
	b := Board{}
	var pins []byte
	err := s.pool.QueryRow(ctx, `SELECT board_pins, ARRAY(SELECT id::text FROM board_photos p WHERE p.user_id = u.id ORDER BY added_at, id)
		FROM users u WHERE u.id = $1`, userID).Scan(&pins, &b.Photos)
	if err == nil && pins != nil {
		err = json.Unmarshal(pins, &b.Pins)
	}
	return b, wrap("board", err)
}

// ArrangeBoard saves the order and size of everything on the board. With nil,
// Dimmer arranges it again.
func (s *Service) ArrangeBoard(ctx context.Context, userID string, pins []Pin) error {
	if len(pins) > maxPins {
		return ErrPins
	}
	seen := map[string]bool{}
	for _, p := range pins {
		if !pinID.MatchString(p.ID) || seen[p.ID] || !photoName.MatchString(p.Photo) || !validWords(p.Text) || p.Height < 0.5 || p.Height > 2.5 {
			return ErrPins
		}
		seen[p.ID] = true
	}
	var saved []byte
	if pins != nil {
		var err error
		if saved, err = json.Marshal(pins); err != nil {
			return wrap("arrange board", err)
		}
	}
	_, err := s.pool.Exec(ctx, "UPDATE users SET board_pins = $2 WHERE id = $1", userID, saved)
	return wrap("arrange board", err)
}

// validWords is the same rule as for the sentences on the board.
func validWords(text string) bool {
	return utf8.ValidString(text) && utf8.RuneCountInString(text) <= 60 && !strings.ContainsFunc(text, unicode.IsControl)
}

// AddBoardPhoto puts a photo on the board. The same ID again changes nothing.
func (s *Service) AddBoardPhoto(ctx context.Context, userID, photoID string, data []byte) error {
	if !validPhoto(data) {
		return ErrPhoto
	}
	return wrap("add board photo", pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if err := lockUser(ctx, tx, userID); err != nil {
			return err
		}
		var have []string
		if err := tx.QueryRow(ctx, "SELECT ARRAY(SELECT id::text FROM board_photos WHERE user_id = $1)", userID).Scan(&have); err != nil {
			return err
		}
		if slices.Contains(have, photoID) {
			return nil
		}
		if len(have) >= MaxBoardPhotos {
			return ErrBoardPhotos
		}
		if err := s.roomFor(ctx, tx, userID, "", data); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, "INSERT INTO board_photos (user_id, id, photo, added_at) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING", userID, photoID, data, s.now())
		return err
	}))
}

// BoardPhoto returns one photo of the board.
func (s *Service) BoardPhoto(ctx context.Context, userID, photoID string) ([]byte, error) {
	var data []byte
	err := s.pool.QueryRow(ctx, "SELECT photo FROM board_photos WHERE user_id = $1 AND id = $2", userID, photoID).Scan(&data)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	return data, wrap("board photo", err)
}

// DeleteBoardPhoto removes a photo for good.
func (s *Service) DeleteBoardPhoto(ctx context.Context, userID, photoID string) error {
	return s.one(ctx, "delete board photo", "DELETE FROM board_photos WHERE user_id = $1 AND id = $2", userID, photoID)
}

// roomFor checks that a photo fits with the user's others, and with those of
// everyone. The photo of goal replaced doesn't count, because the new one takes
// its place.
func (s *Service) roomFor(ctx context.Context, tx pgx.Tx, userID, replaced string, data []byte) error {
	var others int
	if err := tx.QueryRow(ctx, `SELECT (SELECT COALESCE(sum(octet_length(photo)), 0) FROM goals WHERE user_id = $1 AND id::text <> $2)
		+ (SELECT COALESCE(sum(octet_length(photo)), 0) FROM board_photos WHERE user_id = $1)`, userID, replaced).Scan(&others); err != nil {
		return err
	}
	if others+len(data) > MaxPhotosBytes {
		return ErrPhotos
	}
	var all int64
	if err := tx.QueryRow(ctx, `SELECT (SELECT COALESCE(sum(octet_length(photo)), 0) FROM goals WHERE id::text <> $1)
		+ (SELECT COALESCE(sum(octet_length(photo)), 0) FROM board_photos)`, replaced).Scan(&all); err != nil {
		return err
	}
	if all+int64(len(data)) > s.AllPhotos {
		return ErrPhotosFull
	}
	return nil
}
