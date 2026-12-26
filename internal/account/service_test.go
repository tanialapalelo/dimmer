package account_test

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/tanialapalelo/dimmer/internal/account"
	"github.com/tanialapalelo/dimmer/internal/testdb"
)

const code = "test-invite-code"

func TestJoinNeedsTheInviteCode(t *testing.T) {
	pool := testdb.New(t)
	s := account.New(pool, code, time.Now)
	if _, _, err := s.Join(context.Background(), "1.1.1.1", "wrong", "Asia/Jakarta", "en"); !errors.Is(err, account.ErrWrongCode) {
		t.Fatalf("got %v, want ErrWrongCode", err)
	}
	var users int
	if err := pool.QueryRow(context.Background(), "SELECT count(*) FROM users").Scan(&users); err != nil || users != 0 {
		t.Fatalf("users = %d, err %v", users, err)
	}
}

func TestJoinIsRateLimited(t *testing.T) {
	now := time.Now()
	s := account.New(testdb.New(t), code, func() time.Time { return now })
	ctx := context.Background()
	for range 10 {
		if _, _, err := s.Join(ctx, "1.1.1.1", "wrong", "UTC", "en"); !errors.Is(err, account.ErrWrongCode) {
			t.Fatalf("got %v, want ErrWrongCode", err)
		}
	}
	if _, _, err := s.Join(ctx, "1.1.1.1", code, "UTC", "en"); !errors.Is(err, account.ErrTooMany) {
		t.Fatalf("11th try: got %v, want ErrTooMany", err)
	}
	if _, _, err := s.Join(ctx, "2.2.2.2", code, "UTC", "en"); err != nil {
		t.Fatalf("another address: %v", err)
	}
	now = now.Add(15 * time.Minute)
	if _, _, err := s.Join(ctx, "1.1.1.1", code, "UTC", "en"); err != nil {
		t.Fatalf("after 15 minutes: %v", err)
	}
}

func TestJoinRejectsAnUnknownTimezone(t *testing.T) {
	s := account.New(testdb.New(t), code, time.Now)
	for _, tz := range []string{"", "Local", "Mars/Base", "../etc/passwd"} {
		if _, _, err := s.Join(context.Background(), "1.1.1.1", code, tz, "en"); !errors.Is(err, account.ErrTimezone) {
			t.Errorf("%q: got %v, want ErrTimezone", tz, err)
		}
	}
}

func TestTokensAreStoredHashed(t *testing.T) {
	pool := testdb.New(t)
	s := account.New(pool, code, time.Now)
	ctx := context.Background()
	session, restore, err := s.Join(ctx, "1.1.1.1", code, "UTC", "en")
	if err != nil {
		t.Fatal(err)
	}
	var found int
	err = pool.QueryRow(ctx, `SELECT (SELECT count(*) FROM sessions WHERE token_hash = convert_to($1, 'UTF8'))
		+ (SELECT count(*) FROM users WHERE restore_hash = convert_to($2, 'UTF8'))`, session, restore).Scan(&found)
	if err != nil || found != 0 {
		t.Fatalf("plain tokens in the database: %d, err %v", found, err)
	}
	if len(session) < 43 || session == restore {
		t.Fatalf("weak tokens: %q %q", session, restore)
	}
}

func TestNewRestoreLinkReplacesTheOld(t *testing.T) {
	s := account.New(testdb.New(t), code, time.Now)
	ctx := context.Background()
	session, old, err := s.Join(ctx, "1.1.1.1", code, "UTC", "en")
	if err != nil {
		t.Fatal(err)
	}
	user, err := s.User(ctx, session)
	if err != nil {
		t.Fatal(err)
	}
	fresh, err := s.NewRestoreLink(ctx, user.ID)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.Restore(ctx, "1.1.1.1", old); !errors.Is(err, account.ErrNoSession) {
		t.Fatalf("old link: got %v, want ErrNoSession", err)
	}
	second, err := s.Restore(ctx, "1.1.1.1", fresh)
	if err != nil {
		t.Fatal(err)
	}
	if again, err := s.User(ctx, second); err != nil || again.ID != user.ID {
		t.Fatalf("restored %v, err %v, want %s", again, err, user.ID)
	}
}

func TestSessionsExpire(t *testing.T) {
	now := time.Now()
	s := account.New(testdb.New(t), code, func() time.Time { return now })
	ctx := context.Background()
	session, _, err := s.Join(ctx, "1.1.1.1", code, "UTC", "en")
	if err != nil {
		t.Fatal(err)
	}
	now = now.Add(account.SessionLife + time.Second)
	if _, err := s.User(ctx, session); !errors.Is(err, account.ErrNoSession) {
		t.Fatalf("got %v, want ErrNoSession", err)
	}
}

func TestAGuesserNeverLocksOutOthers(t *testing.T) {
	s := account.New(testdb.New(t), code, time.Now)
	ctx := context.Background()
	for i := range 150 {
		_, _, _ = s.Join(ctx, fmt.Sprintf("10.0.0.%d", i), "wrong", "UTC", "en")
	}
	if _, _, err := s.Join(ctx, "1.1.1.1", code, "UTC", "en"); err != nil {
		t.Fatalf("a friend with the right code: %v", err)
	}
}

func TestFriendsOnOneNetworkCanAllJoin(t *testing.T) {
	s := account.New(testdb.New(t), code, time.Now)
	for i := range 15 {
		if _, _, err := s.Join(context.Background(), "1.1.1.1", code, "UTC", "en"); err != nil {
			t.Fatalf("friend %d: %v", i+1, err)
		}
	}
	if _, _, err := s.Join(context.Background(), "1.1.1.1", code, "UTC", "en"); !errors.Is(err, account.ErrJoins) {
		t.Fatalf("got %v, want ErrJoins", err)
	}
}

func TestAUsedSessionIsRenewed(t *testing.T) {
	now := time.Now()
	s := account.New(testdb.New(t), code, func() time.Time { return now })
	ctx := context.Background()
	session, _, err := s.Join(ctx, "1.1.1.1", code, "UTC", "en")
	if err != nil {
		t.Fatal(err)
	}
	if u, err := s.User(ctx, session); err != nil || u.Renewed {
		t.Fatalf("a fresh session: %+v, %v", u, err)
	}
	now = now.Add(account.SessionLife - time.Hour)
	if u, err := s.User(ctx, session); err != nil || !u.Renewed {
		t.Fatalf("an old session: %+v, %v", u, err)
	}
	now = now.Add(2 * time.Hour)
	if _, err := s.User(ctx, session); err != nil {
		t.Fatalf("after its first end: %v", err)
	}
}

func TestSignOutAndDelete(t *testing.T) {
	pool := testdb.New(t)
	s := account.New(pool, code, time.Now)
	ctx := context.Background()
	phone, link, err := s.Join(ctx, "1.1.1.1", code, "UTC", "en")
	if err != nil {
		t.Fatal(err)
	}
	tablet, err := s.Restore(ctx, "1.1.1.1", link)
	if err != nil {
		t.Fatal(err)
	}
	u, err := s.User(ctx, phone)
	if err != nil {
		t.Fatal(err)
	}
	if err := s.SignOut(ctx, u); err != nil {
		t.Fatal(err)
	}
	if _, err := s.User(ctx, phone); !errors.Is(err, account.ErrNoSession) {
		t.Fatalf("signed out phone: %v", err)
	}
	if _, err := s.User(ctx, tablet); err != nil {
		t.Fatalf("the other one: %v", err)
	}
	if err := s.Delete(ctx, u.ID); err != nil {
		t.Fatal(err)
	}
	var left int
	if err := pool.QueryRow(ctx, "SELECT (SELECT count(*) FROM users) + (SELECT count(*) FROM sessions)").Scan(&left); err != nil || left != 0 {
		t.Fatalf("%d rows left, %v", left, err)
	}
	if _, err := s.Restore(ctx, "1.1.1.1", link); !errors.Is(err, account.ErrNoSession) {
		t.Fatalf("the link after deleting: %v", err)
	}
}

func TestUsersAreLimited(t *testing.T) {
	pool := testdb.New(t)
	s := account.New(pool, code, time.Now)
	ctx := context.Background()
	if _, err := pool.Exec(ctx, "INSERT INTO users (restore_hash, timezone) SELECT convert_to(n::text, 'UTF8'), 'UTC' FROM generate_series(1, $1) n", account.MaxUsers); err != nil {
		t.Fatal(err)
	}
	if _, _, err := s.Join(ctx, "1.1.1.1", code, "UTC", "en"); !errors.Is(err, account.ErrFull) {
		t.Fatalf("got %v, want ErrFull", err)
	}
}

func TestAnEmptyBoardDoesNotKeepItsPlace(t *testing.T) {
	pool := testdb.New(t)
	s := account.New(pool, code, time.Now)
	ctx := context.Background()
	if _, err := pool.Exec(ctx, "INSERT INTO users (restore_hash, timezone, created_at) SELECT convert_to(n::text, 'UTF8'), 'UTC', now() - interval '8 days' FROM generate_series(1, $1) n", account.MaxUsers); err != nil {
		t.Fatal(err)
	}
	session, _, err := s.Join(ctx, "1.1.1.1", code, "UTC", "id")
	if err != nil {
		t.Fatal(err)
	}
	if u, err := s.User(ctx, session); err != nil || u.Language != "id" {
		t.Fatalf("got %q, %v", u.Language, err)
	}
}

func TestSignOutOthers(t *testing.T) {
	s := account.New(testdb.New(t), code, time.Now)
	ctx := context.Background()
	mine, link, err := s.Join(ctx, "1.1.1.1", code, "UTC", "en")
	if err != nil {
		t.Fatal(err)
	}
	lost, err := s.Restore(ctx, "1.1.1.1", link)
	if err != nil {
		t.Fatal(err)
	}
	me, err := s.User(ctx, mine)
	if err != nil {
		t.Fatal(err)
	}
	fresh, err := s.SignOutOthers(ctx, me)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.User(ctx, lost); !errors.Is(err, account.ErrNoSession) {
		t.Errorf("the lost phone still works: %v", err)
	}
	if _, err := s.Restore(ctx, "1.1.1.1", link); !errors.Is(err, account.ErrNoSession) {
		t.Errorf("the old link still works: %v", err)
	}
	if _, err := s.User(ctx, mine); err != nil {
		t.Errorf("this phone was signed out: %v", err)
	}
	if _, err := s.Restore(ctx, "1.1.1.1", fresh); err != nil {
		t.Errorf("the new link does not work: %v", err)
	}
}

func TestPhotosOnTheBoardKeepAPlace(t *testing.T) {
	pool := testdb.New(t)
	s := account.New(pool, code, time.Now)
	ctx := context.Background()
	if _, err := pool.Exec(ctx, "INSERT INTO users (restore_hash, timezone, created_at) SELECT convert_to(n::text, 'UTF8'), 'UTC', now() - interval '8 days' FROM generate_series(1, $1) n", account.MaxUsers); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, "INSERT INTO board_photos (user_id, id, photo, added_at) SELECT id, gen_random_uuid(), 'x', now() FROM users"); err != nil {
		t.Fatal(err)
	}
	if _, _, err := s.Join(ctx, "1.1.1.1", code, "UTC", "en"); !errors.Is(err, account.ErrFull) {
		t.Fatalf("got %v, want ErrFull", err)
	}
}

func TestOldSessionsMakeRoom(t *testing.T) {
	pool := testdb.New(t)
	now := time.Now()
	s := account.New(pool, code, func() time.Time { return now })
	ctx := context.Background()
	first, link, err := s.Join(ctx, "1.1.1.1", code, "UTC", "en")
	if err != nil {
		t.Fatal(err)
	}
	var last string
	for range 25 {
		now = now.Add(time.Minute)
		if last, err = s.Restore(ctx, "1.1.1.1", link); err != nil {
			t.Fatal(err)
		}
	}
	var kept int
	if err := pool.QueryRow(ctx, "SELECT count(*) FROM sessions").Scan(&kept); err != nil || kept != 20 {
		t.Fatalf("%d sessions, %v", kept, err)
	}
	if _, err := s.User(ctx, first); !errors.Is(err, account.ErrNoSession) {
		t.Fatalf("the oldest: %v", err)
	}
	if _, err := s.User(ctx, last); err != nil {
		t.Fatalf("the newest: %v", err)
	}
}
