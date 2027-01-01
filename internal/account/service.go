// Package account lets new people in and recognizes them again. There are
// no passwords: a phone holds a session cookie, and a private restore link
// opens the same board on another phone.
package account

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"net/netip"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/tanialapalelo/dimmer/internal/ratelimit"
)

// Errors a handler turns into an answer.
var (
	ErrTooMany   = errors.New("account: too many attempts")
	ErrJoins     = errors.New("account: too many new people from one address")
	ErrNoSession = errors.New("account: no such session or link")
	ErrTimezone  = errors.New("account: unknown time zone")
	ErrBoard     = errors.New("account: unusable reminder time or board lines")
	ErrFull      = errors.New("account: no room for more people")
)

// SessionLife is a little over a year, so a board made in January still opens in December.
const SessionLife = 400 * 24 * time.Hour

// maxSessions is how many browsers stay signed in per person; the oldest go first.
const maxSessions = 20

// emptyLife is how long a board that nothing was ever put on is kept. Someone who joined
// twice, or never came back, doesn't keep someone else out.
const emptyLife = 24 * time.Hour

const (
	attempts      = 10 // wrong ones, per address
	attemptWindow = 15 * time.Minute
	// New boards per address. Many phones can share one address of their mobile
	// provider, but one address should not be able to take every place in a day.
	joinsAnHour, joinsADay = 20, 60
	// The same for a whole IPv6 site (/48), which can hold 65,536 of those addresses.
	joinsASite = 150
	// A session that is used gets a new year once this much of it is gone.
	renewAfter = 7 * 24 * time.Hour
)

// Languages the app speaks.
var Languages = []string{"en", "id"}

// User is a signed-in person.
type User struct {
	ID, Timezone string
	RemindAt     string   // "19:30"
	BoardLines   []string // extra sentences on the vision board
	Language     string   // "en" or "id"
	Calendar     bool     // whether a calendar link is on
	// SessionHash identifies the phone this request came from.
	SessionHash []byte
	// Renewed tells that the session was just extended, so the cookie has to be too.
	Renewed bool
}

// Service owns users, sessions and restore links.
type Service struct {
	pool             *pgxpool.Pool
	maxUsers         int
	now              func() time.Time
	wrong            *ratelimit.Limiter // links that weren't right, by address
	joined, joined24 *ratelimit.Limiter
	site             *ratelimit.Limiter
}

// New returns a Service that lets new people in until there are maxUsers.
func New(pool *pgxpool.Pool, maxUsers int, now func() time.Time) *Service {
	return &Service{pool: pool, maxUsers: maxUsers, now: now, wrong: ratelimit.New(attempts, attemptWindow), joined: ratelimit.New(joinsAnHour, time.Hour), joined24: ratelimit.New(joinsADay, 24*time.Hour), site: ratelimit.New(joinsASite, 24*time.Hour)}
}

// joinLock is any number that nothing else in this database locks.
const joinLock = 727_364_203

// Join makes a new board and returns a session token and a restore token.
func (s *Service) Join(ctx context.Context, address, timezone, language string) (session, restore string, err error) {
	if !ValidTimezone(timezone) {
		return "", "", ErrTimezone
	}
	if !slices.Contains(Languages, language) {
		return "", "", ErrBoard
	}
	// First, so that trying while Dimmer is full doesn't use up an address.
	var room bool
	if err := s.pool.QueryRow(ctx, "SELECT count(*) < $2 FROM users WHERE started OR created_at > $1", s.now().Add(-emptyLife), s.maxUsers).Scan(&room); err != nil {
		return "", "", fmt.Errorf("account: join: %w", err)
	}
	if !room {
		return "", "", ErrFull
	}
	if !s.mayJoin(address) {
		return "", "", ErrJoins
	}
	restore, restoreHash := newToken()
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		// One at a time, or two people could both take the last place.
		if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock($1)", joinLock); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, "DELETE FROM users WHERE NOT started AND created_at <= $1", s.now().Add(-emptyLife)); err != nil {
			return err
		}
		var id string
		if err := tx.QueryRow(ctx, `INSERT INTO users (restore_hash, timezone, language, created_at, started) SELECT $1, $2, $3, $4, false
			WHERE (SELECT count(*) FROM users) < $5 RETURNING id`,
			restoreHash, timezone, language, s.now(), s.maxUsers).Scan(&id); err != nil {
			return err
		}
		session, err = s.newSession(ctx, tx, id)
		return err
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return "", "", ErrFull
	}
	if err != nil {
		return "", "", fmt.Errorf("account: join: %w", err)
	}
	return session, restore, nil
}

// mayJoin counts one more new board for an address.
func (s *Service) mayJoin(address string) bool {
	site := ""
	if p, err := netip.ParsePrefix(address); err == nil {
		site = netip.PrefixFrom(p.Addr(), 48).Masked().String()
	}
	now := s.now()
	if s.joined24.Full(address, now) || s.site.Full(site, now) || !s.joined.Allow(address, now) || !s.joined24.Allow(address, now) {
		return false
	}
	return site == "" || s.site.Allow(site, now)
}

// Restore opens a session for whoever holds the current restore link.
func (s *Service) Restore(ctx context.Context, address, restore string) (string, error) {
	if s.wrong.Full(address, s.now()) {
		return "", ErrTooMany
	}
	var session string
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		var id string
		if err := tx.QueryRow(ctx, "SELECT id FROM users WHERE restore_hash = $1 FOR UPDATE", hash(restore)).Scan(&id); err != nil {
			return err
		}
		var err error
		session, err = s.newSession(ctx, tx, id)
		return err
	})
	if errors.Is(err, pgx.ErrNoRows) {
		s.wrong.Allow(address, s.now())
		return "", ErrNoSession
	}
	if err != nil {
		return "", fmt.Errorf("account: restore: %w", err)
	}
	return session, nil
}

// NewRestoreLink makes a new restore token; the old one stops working.
func (s *Service) NewRestoreLink(ctx context.Context, userID string) (string, error) {
	token, tokenHash := newToken()
	if _, err := s.pool.Exec(ctx, "UPDATE users SET restore_hash = $2 WHERE id = $1", userID, tokenHash); err != nil {
		return "", fmt.Errorf("account: new restore link: %w", err)
	}
	return token, nil
}

// NewCalendarLink makes the token a calendar app reads the plan with. It can do
// nothing else, and an older one stops working.
func (s *Service) NewCalendarLink(ctx context.Context, userID string) (string, error) {
	token, tokenHash := newToken()
	if _, err := s.pool.Exec(ctx, "UPDATE users SET calendar_hash = $2 WHERE id = $1", userID, tokenHash); err != nil {
		return "", fmt.Errorf("account: new calendar link: %w", err)
	}
	return token, nil
}

// EndCalendarLink turns the calendar link off.
func (s *Service) EndCalendarLink(ctx context.Context, userID string) error {
	if _, err := s.pool.Exec(ctx, "UPDATE users SET calendar_hash = NULL WHERE id = $1", userID); err != nil {
		return fmt.Errorf("account: end calendar link: %w", err)
	}
	return nil
}

// CalendarUser returns whose plan a calendar token reads, or ErrNoSession.
func (s *Service) CalendarUser(ctx context.Context, token string) (User, error) {
	var u User
	err := s.pool.QueryRow(ctx, "SELECT id, timezone, remind_at, language FROM users WHERE calendar_hash = $1", hash(token)).
		Scan(&u.ID, &u.Timezone, &u.RemindAt, &u.Language)
	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, ErrNoSession
	}
	if err != nil {
		return User{}, fmt.Errorf("account: read calendar link: %w", err)
	}
	return u, nil
}

// SignOutOthers ends every session but the one u came with, stops reminders on
// those phones, turns off the calendar link and replaces the restore link, so nobody who had access keeps it.
func (s *Service) SignOutOthers(ctx context.Context, u User) (string, error) {
	token, tokenHash := newToken()
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		// First the link, which also makes a Restore in progress finish or fail.
		if _, err := tx.Exec(ctx, "UPDATE users SET restore_hash = $2, calendar_hash = NULL WHERE id = $1", u.ID, tokenHash); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, "DELETE FROM push_subscriptions WHERE user_id = $1 AND session_hash IS DISTINCT FROM $2", u.ID, u.SessionHash); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, "DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2", u.ID, u.SessionHash)
		return err
	})
	if err != nil {
		return "", fmt.Errorf("account: sign out others: %w", err)
	}
	return token, nil
}

// User returns the user behind a session token, or ErrNoSession.
func (s *Service) User(ctx context.Context, session string) (User, error) {
	u := User{SessionHash: hash(session)}
	var expires time.Time
	err := s.pool.QueryRow(ctx, `SELECT u.id, u.timezone, u.remind_at, u.board_lines, u.language, u.calendar_hash IS NOT NULL, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id
		WHERE s.token_hash = $1 AND s.expires_at > $2`, u.SessionHash, s.now()).Scan(&u.ID, &u.Timezone, &u.RemindAt, &u.BoardLines, &u.Language, &u.Calendar, &expires)
	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, ErrNoSession
	}
	if err != nil {
		return User{}, fmt.Errorf("account: read session: %w", err)
	}
	// Someone who keeps coming back is never signed out.
	if renewed := s.now().Add(SessionLife); renewed.Sub(expires) > renewAfter {
		tag, err := s.pool.Exec(ctx, "UPDATE sessions SET expires_at = $2 WHERE token_hash = $1", u.SessionHash, renewed)
		if err != nil {
			return User{}, fmt.Errorf("account: renew session: %w", err)
		}
		u.Renewed = tag.RowsAffected() > 0
	}
	return u, nil
}

// SignOut ends the session u came with.
func (s *Service) SignOut(ctx context.Context, u User) error {
	if _, err := s.pool.Exec(ctx, "DELETE FROM sessions WHERE token_hash = $1", u.SessionHash); err != nil {
		return fmt.Errorf("account: sign out: %w", err)
	}
	return nil
}

// Delete removes a person and everything they saved.
func (s *Service) Delete(ctx context.Context, userID string) error {
	if _, err := s.pool.Exec(ctx, "DELETE FROM users WHERE id = $1", userID); err != nil {
		return fmt.Errorf("account: delete: %w", err)
	}
	return nil
}

// SetLanguage chooses the language of the notifications.
func (s *Service) SetLanguage(ctx context.Context, userID, language string) error {
	if !slices.Contains(Languages, language) {
		return ErrBoard
	}
	if _, err := s.pool.Exec(ctx, "UPDATE users SET language = $2 WHERE id = $1", userID, language); err != nil {
		return fmt.Errorf("account: set language: %w", err)
	}
	return nil
}

// SetTimezone follows the user when they travel.
func (s *Service) SetTimezone(ctx context.Context, userID, timezone string) error {
	if !ValidTimezone(timezone) {
		return ErrTimezone
	}
	if _, err := s.pool.Exec(ctx, "UPDATE users SET timezone = $2 WHERE id = $1", userID, timezone); err != nil {
		return fmt.Errorf("account: set time zone: %w", err)
	}
	return nil
}

// MaxBoardLines is how many extra sentences fit on the vision board.
const MaxBoardLines = 12

// SetPreferences saves the reminder time and the extra sentences on the board.
// Another time that is still to come today brings a reminder then, also when
// today's was sent already.
func (s *Service) SetPreferences(ctx context.Context, userID, remindAt string, lines []string) error {
	if _, err := time.Parse("15:04", remindAt); err != nil || len(remindAt) != 5 || len(lines) > MaxBoardLines {
		return ErrBoard
	}
	cleaned := []string{}
	for _, line := range lines {
		line = strings.TrimSpace(line)
		if !utf8.ValidString(line) || utf8.RuneCountInString(line) > 60 || strings.ContainsFunc(line, unicode.IsControl) {
			return ErrBoard
		}
		if line != "" {
			cleaned = append(cleaned, line)
		}
	}
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `UPDATE reminders r SET replaced = true FROM users u
			WHERE u.id = $1 AND r.user_id = u.id AND u.remind_at <> $2 AND r.follows IS NULL AND NOT r.replaced
				AND r.local_date = ($3::timestamptz AT TIME ZONE u.timezone)::date
				AND to_char($3::timestamptz AT TIME ZONE u.timezone, 'HH24:MI') <= $2`, userID, remindAt, s.now()); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, "UPDATE users SET remind_at = $2, board_lines = $3 WHERE id = $1", userID, remindAt, cleaned)
		return err
	})
	if err != nil {
		return fmt.Errorf("account: set preferences: %w", err)
	}
	return nil
}

// ValidTimezone reports whether name is a time zone such as "Asia/Jakarta".
func ValidTimezone(name string) bool {
	if name == "" || name == "Local" || len(name) > 64 {
		return false
	}
	_, err := time.LoadLocation(name)
	return err == nil
}

func (s *Service) newSession(ctx context.Context, tx pgx.Tx, userID string) (string, error) {
	token, tokenHash := newToken()
	if _, err := tx.Exec(ctx, `DELETE FROM sessions WHERE user_id = $1 AND (expires_at <= $2 OR token_hash IN
		(SELECT token_hash FROM sessions WHERE user_id = $1 ORDER BY expires_at DESC OFFSET $3))`, userID, s.now(), maxSessions-1); err != nil {
		return "", err
	}
	_, err := tx.Exec(ctx, "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)",
		tokenHash, userID, s.now().Add(SessionLife))
	return token, err
}

func newToken() (token string, tokenHash []byte) {
	b := make([]byte, 32)
	_, _ = rand.Read(b) // never fails: crypto/rand ends the program instead
	token = base64.RawURLEncoding.EncodeToString(b)
	return token, hash(token)
}

func hash(token string) []byte {
	h := sha256.Sum256([]byte(token))
	return h[:]
}
