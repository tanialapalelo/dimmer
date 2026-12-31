package config

import (
	"strings"
	"testing"
)

func TestFromEnv(t *testing.T) {
	good := map[string]string{
		"DATABASE_URL": "postgres://x", "MAX_PEOPLE": "", "CONTACT": "", "UMAMI_WEBSITE_ID": "01234567-89ab-cdef-0123-456789abcdef", "VAPID_PUBLIC_KEY": "a", "VAPID_PRIVATE_KEY": "b", "SITE_URL": "https://dimmer.example", "PORT": "",
	}
	set := func(t *testing.T) {
		for k, v := range good {
			t.Setenv(k, v)
		}
	}
	t.Run("complete", func(t *testing.T) {
		set(t)
		if c, err := FromEnv(); err != nil || c.Addr != ":8080" || c.TrustProxy || c.MaxPeople != 500 {
			t.Fatalf("got %+v, %v", c, err)
		}
	})
	t.Run("on one's own computer", func(t *testing.T) {
		set(t)
		t.Setenv("SITE_URL", "http://localhost:8137")
		t.Setenv("VAPID_PUBLIC_KEY", "")
		t.Setenv("VAPID_PRIVATE_KEY", "")
		if c, err := FromEnv(); err != nil || !c.Local() {
			t.Fatalf("got %+v, %v", c, err)
		}
	})
	for k, bad := range map[string]string{"DATABASE_URL": "", "MAX_PEOPLE": "-1", "CONTACT": "javascript:alert(1)", "UMAMI_WEBSITE_ID": "my site", "VAPID_PUBLIC_KEY": "", "SITE_URL": "http://localhost.example", "PORT": "abc"} {
		t.Run(k, func(t *testing.T) {
			set(t)
			t.Setenv(k, bad)
			if _, err := FromEnv(); err == nil || !strings.Contains(err.Error(), k) {
				t.Fatalf("got %v, want an error that names %s", err, k)
			}
		})
	}
}
