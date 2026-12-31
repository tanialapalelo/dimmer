package account_test

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/tanialapalelo/dimmer/internal/account"
	"github.com/tanialapalelo/dimmer/internal/goals"
	"github.com/tanialapalelo/dimmer/internal/testdb"
)

const people = 500

func TestJoinRejectsAnUnknownTimezone(t *testing.T) {
	s := account.New(testdb.New(t), people, time.Now)
	for _, tz := range []string{"", "Local", "Mars/Base", "../etc/passwd"} {
		if _, _, err := s.Join(context.Background(), "1.1.1.1", tz, "en"); !errors.Is(err, account.ErrTimezone) {
			t.Errorf("%q: got %v, want ErrTimezone", tz, err)
		}
	}
}

func TestTokensAreStoredHashed(t *testing.T) {
	pool := testdb.New(t)
	s := account.New(pool, people, time.Now)
	ctx := context.Background()
	session, restore, err := s.Join(ctx, "1.1.1.1", "UTC", "en")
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
	s := account.New(testdb.New(t), people, time.Now)
	ctx := context.Background()
	session, old, err := s.Join(ctx, "1.1.1.1", "UTC", "en")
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
	s := account.New(testdb.New(t), people, func() time.Time { return now })
	ctx := context.Background()
	session, _, err := s.Join(ctx, "1.1.1.1", "UTC", "en")
	if err != nil {
		t.Fatal(err)
	}
	now = now.Add(account.SessionLife + time.Second)
	if _, err := s.User(ctx, session); !errors.Is(err, account.ErrNoSession) {
		t.Fatalf("got %v, want ErrNoSession", err)
	}
}

func TestAGuesserNeverLocksOutOthers(t *testing.T) {
	s := account.New(testdb.New(t), people, time.Now)
	ctx := context.Background()
	_, link, err := s.Join(ctx, "1.1.1.1", "UTC", "en")
	if err != nil {
		t.Fatal(err)
	}
	for range 10 {
		if _, err := s.Restore(ctx, "6.6.6.6", "guess"); !errors.Is(err, account.ErrNoSession) {
			t.Fatalf("got %v, want ErrNoSession", err)
		}
	}
	if _, err := s.Restore(ctx, "6.6.6.6", link); !errors.Is(err, account.ErrTooMany) {
		t.Fatalf("the 11th try: got %v, want ErrTooMany", err)
	}
	if _, err := s.Restore(ctx, "1.1.1.1", link); err != nil {
		t.Fatalf("someone else: %v", err)
	}
}

func TestNewBoardsPerAddressAreLimited(t *testing.T) {
	now := time.Now()
	s := account.New(testdb.New(t), people, func() time.Time { return now })
	join := func(address string) error {
		_, _, err := s.Join(context.Background(), address, "UTC", "en")
		return err
	}
	for hour := range 3 {
		for i := range 20 {
			if err := join("1.1.1.1"); err != nil {
				t.Fatalf("hour %d, board %d: %v", hour, i+1, err)
			}
		}
		if err := join("1.1.1.1"); !errors.Is(err, account.ErrJoins) {
			t.Fatalf("hour %d: got %v, want ErrJoins", hour, err)
		}
		now = now.Add(time.Hour)
	}
	if err := join("1.1.1.1"); !errors.Is(err, account.ErrJoins) {
		t.Fatalf("after 60 in a day: got %v, want ErrJoins", err)
	}
	if err := join("2.2.2.2"); err != nil {
		t.Fatalf("another address: %v", err)
	}
	now = now.Add(24 * time.Hour)
	if err := join("1.1.1.1"); err != nil {
		t.Fatalf("the next day: %v", err)
	}
}

func TestAUsedSessionIsRenewed(t *testing.T) {
	now := time.Now()
	s := account.New(testdb.New(t), people, func() time.Time { return now })
	ctx := context.Background()
	session, _, err := s.Join(ctx, "1.1.1.1", "UTC", "en")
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
	s := account.New(pool, people, time.Now)
	ctx := context.Background()
	phone, link, err := s.Join(ctx, "1.1.1.1", "UTC", "en")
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
	s := account.New(pool, people, time.Now)
	ctx := context.Background()
	if _, err := pool.Exec(ctx, "INSERT INTO users (restore_hash, timezone) SELECT convert_to(n::text, 'UTF8'), 'UTC' FROM generate_series(1, $1) n", people); err != nil {
		t.Fatal(err)
	}
	if _, _, err := s.Join(ctx, "1.1.1.1", "UTC", "en"); !errors.Is(err, account.ErrFull) {
		t.Fatalf("got %v, want ErrFull", err)
	}
}

func TestAnEmptyBoardDoesNotKeepItsPlace(t *testing.T) {
	pool := testdb.New(t)
	s := account.New(pool, people, time.Now)
	ctx := context.Background()
	if _, err := pool.Exec(ctx, "INSERT INTO users (restore_hash, timezone, created_at, started) SELECT convert_to(n::text, 'UTF8'), 'UTC', now() - interval '8 days', false FROM generate_series(1, $1) n", people); err != nil {
		t.Fatal(err)
	}
	session, _, err := s.Join(ctx, "1.1.1.1", "UTC", "id")
	if err != nil {
		t.Fatal(err)
	}
	if u, err := s.User(ctx, session); err != nil || u.Language != "id" {
		t.Fatalf("got %q, %v", u.Language, err)
	}
	var left int
	if err := pool.QueryRow(ctx, "SELECT count(*) FROM users").Scan(&left); err != nil || left != 1 {
		t.Fatalf("%d boards left, %v: what is empty must be gone, or it could still be filled", left, err)
	}
}

func TestABoardInUseStays(t *testing.T) {
	pool := testdb.New(t)
	now := time.Now()
	s := account.New(pool, people, func() time.Time { return now })
	g := goals.New(pool, func() time.Time { return now })
	ctx := context.Background()
	session, _, err := s.Join(ctx, "1.1.1.1", "UTC", "en")
	if err != nil {
		t.Fatal(err)
	}
	u, err := s.User(ctx, session)
	if err != nil {
		t.Fatal(err)
	}
	made, err := g.Create(ctx, u.ID, goals.Input{Title: "Run", StepLow: "a", StepMedium: "b", StepFull: "c", PerWeek: 1})
	if err != nil {
		t.Fatal(err)
	}
	if err := g.Delete(ctx, u.ID, made.ID); err != nil { // to start over, for example
		t.Fatal(err)
	}
	now = now.Add(72 * time.Hour)
	if _, _, err := s.Join(ctx, "2.2.2.2", "UTC", "en"); err != nil {
		t.Fatal(err)
	}
	if _, err := s.User(ctx, session); err != nil {
		t.Fatalf("someone who used the board lost it: %v", err)
	}
}

func TestFullDoesNotUseUpAnAddress(t *testing.T) {
	s := account.New(testdb.New(t), 0, time.Now)
	for range 80 {
		if _, _, err := s.Join(context.Background(), "1.1.1.1", "UTC", "en"); !errors.Is(err, account.ErrFull) {
			t.Fatalf("got %v, want ErrFull every time", err)
		}
	}
}

func TestOneIPv6SiteCannotTakeEveryPlace(t *testing.T) {
	s := account.New(testdb.New(t), 1000, time.Now)
	ctx := context.Background()
	in := 0
	for n := range 200 {
		_, _, err := s.Join(ctx, fmt.Sprintf("2001:db8:1:%x::/64", n), "UTC", "en")
		if err == nil {
			in++
		} else if !errors.Is(err, account.ErrJoins) {
			t.Fatal(err)
		}
	}
	if in != 150 {
		t.Errorf("%d boards from one site, want 150", in)
	}
	if _, _, err := s.Join(ctx, "2001:db8:2:1::/64", "UTC", "en"); err != nil {
		t.Errorf("another site: %v", err)
	}
}

func TestSignOutOthers(t *testing.T) {
	s := account.New(testdb.New(t), people, time.Now)
	ctx := context.Background()
	mine, link, err := s.Join(ctx, "1.1.1.1", "UTC", "en")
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

func TestOldSessionsMakeRoom(t *testing.T) {
	pool := testdb.New(t)
	now := time.Now()
	s := account.New(pool, people, func() time.Time { return now })
	ctx := context.Background()
	first, link, err := s.Join(ctx, "1.1.1.1", "UTC", "en")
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
