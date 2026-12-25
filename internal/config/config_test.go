package config

import (
	"strings"
	"testing"
)

func TestFromEnv(t *testing.T) {
	good := map[string]string{
		"DATABASE_URL": "postgres://x", "INVITE_CODE": "twelve-chars", "VAPID_PUBLIC_KEY": "a", "VAPID_PRIVATE_KEY": "b", "SITE_URL": "https://dimmer.example", "PORT": "",
	}
	set := func(t *testing.T) {
		for k, v := range good {
			t.Setenv(k, v)
		}
	}
	t.Run("complete", func(t *testing.T) {
		set(t)
		if c, err := FromEnv(); err != nil || c.Addr != ":8080" || c.TrustProxy {
			t.Fatalf("got %+v, %v", c, err)
		}
	})
	for k, bad := range map[string]string{"DATABASE_URL": "", "INVITE_CODE": "short", "VAPID_PUBLIC_KEY": "", "SITE_URL": "http://x", "PORT": "abc"} {
		t.Run(k, func(t *testing.T) {
			set(t)
			t.Setenv(k, bad)
			if _, err := FromEnv(); err == nil || !strings.Contains(err.Error(), k) {
				t.Fatalf("got %v, want an error that names %s", err, k)
			}
		})
	}
}
