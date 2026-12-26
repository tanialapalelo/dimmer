package push

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/tanialapalelo/dimmer/internal/account"
)

// MaxPerUser is how many browsers one person can be reminded on.
const MaxPerUser = 5

// ErrInvalid means the browser sent something that is not a push subscription.
var ErrInvalid = errors.New("push: not a valid subscription")

// Store keeps each user's subscriptions.
type Store struct {
	pool *pgxpool.Pool
}

// NewStore returns a Store.
func NewStore(pool *pgxpool.Pool) *Store { return &Store{pool: pool} }

// Save adds or refreshes the browser u is using and drops the oldest above MaxPerUser.
func (s *Store) Save(ctx context.Context, u account.User, sub Subscription) error {
	if len(sub.Endpoint) > 2048 || !ValidEndpoint(sub.Endpoint) || keyLength(sub.P256dh) != 65 || keyLength(sub.Auth) != 16 {
		return ErrInvalid
	}
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth, session_hash) VALUES ($1, $2, $3, $4, $5)
			ON CONFLICT (endpoint) DO UPDATE SET user_id = $2, p256dh = $3, auth = $4, session_hash = $5, saved_at = clock_timestamp()`,
			sub.Endpoint, u.ID, sub.P256dh, sub.Auth, u.SessionHash); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `DELETE FROM push_subscriptions WHERE endpoint IN
			(SELECT endpoint FROM push_subscriptions WHERE user_id = $1 ORDER BY saved_at DESC OFFSET $2)`, u.ID, MaxPerUser)
		return err
	})
	if err != nil {
		return fmt.Errorf("push: save subscription: %w", err)
	}
	return nil
}

// For returns the user's subscriptions, newest first.
func (s *Store) For(ctx context.Context, userID string) ([]Subscription, error) {
	rows, err := s.pool.Query(ctx, "SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = $1 ORDER BY saved_at DESC", userID)
	if err != nil {
		return nil, fmt.Errorf("push: read subscriptions: %w", err)
	}
	subs, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Subscription])
	if err != nil {
		return nil, fmt.Errorf("push: read subscriptions: %w", err)
	}
	return subs, nil
}

// Remove forgets one of the user's own browsers.
func (s *Store) Remove(ctx context.Context, userID, endpoint string) error {
	if _, err := s.pool.Exec(ctx, "DELETE FROM push_subscriptions WHERE user_id = $1 AND endpoint = $2", userID, endpoint); err != nil {
		return fmt.Errorf("push: remove subscription: %w", err)
	}
	return nil
}

// Delete forgets a subscription.
func (s *Store) Delete(ctx context.Context, endpoint string) error {
	if _, err := s.pool.Exec(ctx, "DELETE FROM push_subscriptions WHERE endpoint = $1", endpoint); err != nil {
		return fmt.Errorf("push: delete subscription: %w", err)
	}
	return nil
}

func keyLength(encoded string) int {
	b, err := base64.RawURLEncoding.DecodeString(strings.TrimRight(encoded, "="))
	if err != nil {
		return -1
	}
	return len(b)
}
