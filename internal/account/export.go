package account

import (
	"archive/zip"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"

	"github.com/jackc/pgx/v5"
)

// everything is all that is saved about user $1, except photos, which are
// files of their own, and secrets, which would let a reader of the file in.
const everything = `SELECT jsonb_pretty(jsonb_build_object(
	'account', (SELECT to_jsonb(u) - 'restore_hash' - 'calendar_hash' || jsonb_build_object('has_calendar_link', u.calendar_hash IS NOT NULL) FROM users u WHERE u.id = $1),
	'goals', (SELECT COALESCE(jsonb_agg(to_jsonb(g) - 'photo' - 'user_id' ORDER BY g.position), '[]') FROM (SELECT id, kind, title, why, line, step_low, step_medium, step_full,
		per_week, days, deadline, start_value, target_value, unit, topic, position, created_at, reached_on, photo IS NOT NULL AS has_photo FROM goals WHERE user_id = $1) g),
	'pieces', (SELECT COALESCE(jsonb_agg(to_jsonb(p) ORDER BY p.goal_id, p.position), '[]') FROM pieces p JOIN goals g ON g.id = p.goal_id WHERE g.user_id = $1),
	'finished_steps', (SELECT COALESCE(jsonb_agg(to_jsonb(d) ORDER BY d.local_date), '[]') FROM done_steps d JOIN goals g ON g.id = d.goal_id WHERE g.user_id = $1),
	'not_today', (SELECT COALESCE(jsonb_agg(to_jsonb(k) ORDER BY k.local_date), '[]') FROM skips k JOIN goals g ON g.id = k.goal_id WHERE g.user_id = $1),
	'check_ins', (SELECT COALESCE(jsonb_agg(to_jsonb(c) ORDER BY c.local_date), '[]') FROM checkins c JOIN goals g ON g.id = c.goal_id WHERE g.user_id = $1),
	'amounts', (SELECT COALESCE(jsonb_agg(to_jsonb(a) ORDER BY a.added_at), '[]') FROM amounts a JOIN goals g ON g.id = a.goal_id WHERE g.user_id = $1),
	'notes', (SELECT COALESCE(jsonb_agg(to_jsonb(n) ORDER BY n.local_date), '[]') FROM notes n JOIN goals g ON g.id = n.goal_id WHERE g.user_id = $1),
	'todos', (SELECT COALESCE(jsonb_agg(to_jsonb(t) - 'user_id' ORDER BY t.created_at), '[]') FROM todos t WHERE t.user_id = $1),
	'kept_weeks', (SELECT COALESCE(jsonb_agg(w.monday ORDER BY w.monday), '[]') FROM kept_weeks w WHERE w.user_id = $1),
	'breaks', (SELECT COALESCE(jsonb_agg(to_jsonb(b) - 'user_id' ORDER BY b.first_day), '[]') FROM breaks b WHERE b.user_id = $1),
	'reminders', (SELECT COALESCE(jsonb_agg(to_jsonb(r) - 'user_id' ORDER BY r.local_date), '[]') FROM reminders r WHERE r.user_id = $1),
	'ai_plans_asked_at', (SELECT COALESCE(jsonb_agg(a.asked_at ORDER BY a.asked_at), '[]') FROM plans a WHERE a.user_id = $1),
	'phones_with_reminders', (SELECT count(*) FROM push_subscriptions s WHERE s.user_id = $1)
))::text`

// Export writes everything a person saved as a zip file.
func (s *Service) Export(ctx context.Context, userID string, to io.Writer) error {
	z := zip.NewWriter(to)
	err := pgx.BeginTxFunc(ctx, s.pool, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		var data string
		if err := tx.QueryRow(ctx, everything, userID).Scan(&data); err != nil {
			return err
		}
		if !json.Valid([]byte(data)) {
			return errors.New("the data is not JSON")
		}
		if err := add(z, "dimmer.json", []byte(data)); err != nil {
			return err
		}
		rows, err := tx.Query(ctx, `SELECT id::text, photo FROM goals WHERE user_id = $1 AND photo IS NOT NULL
			UNION ALL SELECT 'board-' || id, photo FROM board_photos WHERE user_id = $1`, userID)
		if err != nil {
			return err
		}
		var id string
		var photo []byte
		_, err = pgx.ForEachRow(rows, []any{&id, &photo}, func() error { return add(z, "photos/"+id+".jpg", photo) })
		return err
	})
	if err == nil {
		err = z.Close()
	}
	if err != nil {
		return fmt.Errorf("account: export: %w", err)
	}
	return nil
}

func add(z *zip.Writer, name string, data []byte) error {
	w, err := z.Create(name)
	if err != nil {
		return err
	}
	_, err = w.Write(data)
	return err
}
