package push

import (
	"context"
	"crypto/ecdh"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	webpush "github.com/SherClockHolmes/webpush-go"
)

func newTestSender(t *testing.T, client *http.Client) *Sender {
	t.Helper()
	private, public, err := webpush.GenerateVAPIDKeys()
	if err != nil {
		t.Fatal(err)
	}
	return NewSender(public, private, "https://dimmer.example", client)
}

func testSubscription(t *testing.T, endpoint string) Subscription {
	t.Helper()
	key, err := ecdh.P256().GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	return Subscription{
		Endpoint: endpoint,
		P256dh:   base64.RawURLEncoding.EncodeToString(key.PublicKey().Bytes()),
		Auth:     base64.RawURLEncoding.EncodeToString([]byte("0123456789abcdef")),
	}
}

func TestSendIsUrgentAndExpires(t *testing.T) {
	var got http.Header
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got = r.Header.Clone()
		w.WriteHeader(http.StatusCreated)
	}))
	defer srv.Close()

	err := newTestSender(t, srv.Client()).Send(context.Background(), testSubscription(t, srv.URL), Message{Title: "Solve one problem"})
	if err != nil {
		t.Fatal(err)
	}
	if got.Get("Urgency") != "high" || got.Get("TTL") != "14400" {
		t.Fatalf("Urgency %q, TTL %q", got.Get("Urgency"), got.Get("TTL"))
	}
}

func TestSendReportsGone(t *testing.T) {
	for _, status := range []int{http.StatusNotFound, http.StatusGone} {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(status) }))
		err := newTestSender(t, srv.Client()).Send(context.Background(), testSubscription(t, srv.URL), Message{})
		srv.Close()
		if !errors.Is(err, ErrGone) {
			t.Errorf("status %d: got %v, want ErrGone", status, err)
		}
	}
}

func TestSendReportsOtherFailures(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusInternalServerError) }))
	defer srv.Close()
	err := newTestSender(t, srv.Client()).Send(context.Background(), testSubscription(t, srv.URL), Message{})
	if err == nil || errors.Is(err, ErrGone) {
		t.Fatalf("got %v, want an error that is not ErrGone", err)
	}
}

// The server posts to whatever endpoint the browser hands over, so only real
// push services are allowed.
func TestValidEndpoint(t *testing.T) {
	for raw, want := range map[string]bool{
		"https://fcm.googleapis.com/fcm/send/abc":                true,
		"https://web.push.apple.com/abc":                         true,
		"https://updates.push.services.mozilla.com/wpush/v2/abc": true,
		"https://wns2-sg2p.notify.windows.com/w/?token=abc":      true,
		"http://fcm.googleapis.com/fcm/send/abc":                 false,
		"https://127.0.0.1/x":                                    false,
		"https://fcm.googleapis.com:8443/x":                      false,
		"https://user@fcm.googleapis.com/x":                      false,
		"https://evilfcm.googleapis.com.example.org/x":           false,
		"https://evilnotify.windows.com/x":                       false,
		"":                                                       false,
	} {
		if got := ValidEndpoint(raw); got != want {
			t.Errorf("ValidEndpoint(%q) = %v, want %v", raw, got, want)
		}
	}
}

// The endpoint is a secret address, and errors end up in the log.
func TestErrorsHideTheEndpoint(t *testing.T) {
	srv := httptest.NewServer(http.NotFoundHandler())
	srv.Close()
	err := newTestSender(t, http.DefaultClient).Send(context.Background(), testSubscription(t, srv.URL+"/secret-token"), Message{})
	if err == nil || strings.Contains(err.Error(), "secret-token") {
		t.Fatalf("got %v", err)
	}
}
