package planner

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Plans cost money, so one person and everyone together have a limit for each
// 24 hours. Only someone who keeps
// deleting the account and joining again could use up what is there for all.
const (
	PerPerson = 5
	ForAll    = 60
)

// quotaLock is any number that nothing else in this database locks.
const quotaLock = 727_364_204

// Quota counts plans in the database, so a restart doesn't give a new budget.
type Quota struct {
	pool *pgxpool.Pool
	now  func() time.Time
}

// NewQuota returns a Quota.
func NewQuota(pool *pgxpool.Pool, now func() time.Time) *Quota { return &Quota{pool: pool, now: now} }

// Take reports whether the person may ask for one more plan, and counts it.
func (q *Quota) Take(ctx context.Context, userID string) (bool, error) {
	allowed := false
	err := pgx.BeginFunc(ctx, q.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock($1)", quotaLock); err != nil {
			return err
		}
		var own, all int
		if err := tx.QueryRow(ctx, "SELECT count(*) FILTER (WHERE user_id = $1), count(*) FROM plans WHERE asked_at > $2",
			userID, q.now().Add(-24*time.Hour)).Scan(&own, &all); err != nil {
			return err
		}
		if own >= PerPerson || all >= ForAll {
			return nil
		}
		allowed = true
		_, err := tx.Exec(ctx, "INSERT INTO plans (user_id, asked_at) VALUES ($1, $2)", userID, q.now())
		return err
	})
	if err != nil {
		return false, fmt.Errorf("planner: count the plan: %w", err)
	}
	return allowed, nil
}
