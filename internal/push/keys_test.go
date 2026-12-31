package push_test

import (
	"context"
	"testing"

	"github.com/tanialapalelo/dimmer/internal/push"
	"github.com/tanialapalelo/dimmer/internal/testdb"
)

func TestKeysAreMadeOnceAndKept(t *testing.T) {
	pool := testdb.New(t)
	public, private, err := push.Keys(context.Background(), pool)
	if err != nil || public == "" || private == "" || public == private {
		t.Fatalf("got %q, %v", public, err)
	}
	again, same, err := push.Keys(context.Background(), pool)
	if err != nil || again != public || same != private {
		t.Fatalf("a restart made other keys: %q and %q, %v", public, again, err)
	}
}
