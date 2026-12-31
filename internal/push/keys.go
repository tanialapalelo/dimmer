package push

import (
	"context"
	"fmt"

	webpush "github.com/SherClockHolmes/webpush-go"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Keys returns the keys that sign notifications for a server without any in
// its settings. The first time it makes them, and after that they stay.
func Keys(ctx context.Context, pool *pgxpool.Pool) (public, private string, err error) {
	private, public, err = webpush.GenerateVAPIDKeys()
	if err != nil {
		return "", "", fmt.Errorf("push: make keys: %w", err)
	}
	if _, err := pool.Exec(ctx, "INSERT INTO push_keys (public_key, private_key) VALUES ($1, $2) ON CONFLICT DO NOTHING", public, private); err != nil {
		return "", "", fmt.Errorf("push: save keys: %w", err)
	}
	if err := pool.QueryRow(ctx, "SELECT public_key, private_key FROM push_keys").Scan(&public, &private); err != nil {
		return "", "", fmt.Errorf("push: read keys: %w", err)
	}
	return public, private, nil
}
