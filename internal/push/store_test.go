package push_test

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/tanialapalelo/dimmer/internal/account"
	"github.com/tanialapalelo/dimmer/internal/push"
	"github.com/tanialapalelo/dimmer/internal/testdb"
)

func TestSaveSubscription(t *testing.T) {
	pool := testdb.New(t)
	ctx := context.Background()
	a := account.New(pool, "test-invite-code", time.Now)
	session, _, err := a.Join(ctx, "x", "test-invite-code", "UTC", "en")
	if err != nil {
		t.Fatal(err)
	}
	u, err := a.User(ctx, session)
	if err != nil {
		t.Fatal(err)
	}
	store := push.NewStore(pool)
	key := base64.RawURLEncoding.EncodeToString(append([]byte{4}, make([]byte, 64)...))
	auth := base64.RawURLEncoding.EncodeToString(make([]byte, 16))

	for name, bad := range map[string]push.Subscription{
		"private address": {Endpoint: "https://10.0.0.1/x", P256dh: key, Auth: auth},
		"short key":       {Endpoint: "https://fcm.googleapis.com/x", P256dh: "abc", Auth: auth},
		"short auth":      {Endpoint: "https://fcm.googleapis.com/x", P256dh: key, Auth: "abc"},
	} {
		if err := store.Save(ctx, u, bad); !errors.Is(err, push.ErrInvalid) {
			t.Errorf("%s: got %v, want ErrInvalid", name, err)
		}
	}
	// Browsers replace subscriptions over time; only the newest few are kept.
	for i := range push.MaxPerUser + 3 {
		if err := store.Save(ctx, u, push.Subscription{Endpoint: fmt.Sprintf("https://fcm.googleapis.com/%d", i), P256dh: key, Auth: auth}); err != nil {
			t.Fatal(err)
		}
	}
	subs, err := store.For(ctx, u.ID)
	if err != nil || len(subs) != push.MaxPerUser {
		t.Fatalf("%d subscriptions, err %v, want %d", len(subs), err, push.MaxPerUser)
	}
	if subs[0].Endpoint != fmt.Sprintf("https://fcm.googleapis.com/%d", push.MaxPerUser+2) {
		t.Fatalf("newest is %s", subs[0].Endpoint)
	}
	// A phone that is signed out stops getting reminders.
	link, err := a.NewRestoreLink(ctx, u.ID)
	if err != nil {
		t.Fatal(err)
	}
	other, err := a.Restore(ctx, "x", link)
	if err != nil {
		t.Fatal(err)
	}
	me, err := a.User(ctx, other)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := a.SignOutOthers(ctx, me); err != nil {
		t.Fatal(err)
	}
	if subs, err := store.For(ctx, u.ID); err != nil || len(subs) != 0 {
		t.Fatalf("signed-out phone still has %d subscriptions, err %v", len(subs), err)
	}
}
