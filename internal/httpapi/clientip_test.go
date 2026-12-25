package httpapi

import (
	"net/http/httptest"
	"testing"
)

// One home gets a whole /64 of IPv6 addresses, so the limit counts the /64.
func TestClientIP(t *testing.T) {
	for _, c := range []struct {
		trust           bool
		forwarded, want string
	}{
		{true, "9.9.9.9, 1.2.3.4", "1.2.3.4"},
		{false, "1.2.3.4", "192.0.2.1"},
		{true, "2001:db8:1:2:aaaa::1", "2001:db8:1:2::/64"},
		{true, "2001:db8:1:2:bbbb::9", "2001:db8:1:2::/64"},
		{true, "::ffff:1.2.3.4", "1.2.3.4"},
		{true, "not an address", "192.0.2.1"},
	} {
		r := httptest.NewRequest("POST", "/api/join", nil)
		r.Header.Set("X-Forwarded-For", c.forwarded)
		if got := (Deps{TrustProxy: c.trust}).clientIP(r); got != c.want {
			t.Errorf("%q, trust %v: got %s, want %s", c.forwarded, c.trust, got, c.want)
		}
	}
}
