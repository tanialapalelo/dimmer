// Package push sends Web Push notifications and keeps the subscriptions they go to.
package push

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"

	webpush "github.com/SherClockHolmes/webpush-go"
)

// ErrGone means the browser dropped this subscription; delete it.
var ErrGone = errors.New("push: subscription is gone")

// ttlSeconds is how long a push service keeps trying: a step for tonight is
// no use tomorrow morning.
const ttlSeconds = 4 * 60 * 60

// Subscription is one browser on one device.
type Subscription struct {
	Endpoint, P256dh, Auth string
}

// Message is what the service worker receives and shows.
type Message struct {
	ReminderID string   `json:"reminderId"`
	Title      string   `json:"title"`
	Body       string   `json:"body"`
	Actions    []string `json:"actions"` // "done", "low"
	Language   string   `json:"language"`
	Open       string   `json:"open,omitempty"` // "review" opens the look back instead of today
}

// Sender signs and sends messages with the server's VAPID keys.
type Sender struct {
	publicKey, privateKey, contact string
	client                         *http.Client
}

// NewSender returns a Sender. contact is the site's URL, which push services
// may use to reach whoever runs the server.
func NewSender(publicKey, privateKey, contact string, client *http.Client) *Sender {
	return &Sender{publicKey: publicKey, privateKey: privateKey, contact: contact, client: client}
}

// Send delivers one message. It returns ErrGone when the subscription no longer exists.
func (s *Sender) Send(ctx context.Context, sub Subscription, m Message) error {
	body, err := json.Marshal(m)
	if err != nil {
		return fmt.Errorf("push: encode message: %w", err)
	}
	resp, err := webpush.SendNotificationWithContext(ctx, body, &webpush.Subscription{
		Endpoint: sub.Endpoint,
		Keys:     webpush.Keys{P256dh: sub.P256dh, Auth: sub.Auth},
	}, &webpush.Options{
		HTTPClient:      s.client,
		Subscriber:      s.contact,
		VAPIDPublicKey:  s.publicKey,
		VAPIDPrivateKey: s.privateKey,
		TTL:             ttlSeconds,
		Urgency:         webpush.UrgencyHigh, // lets Android deliver while the phone sleeps
	})
	if err != nil {
		// Errors end up in the log, and the address in this one is secret.
		var withURL *url.Error
		if errors.As(err, &withURL) {
			err = withURL.Err
		}
		return fmt.Errorf("push: send: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4<<10))

	switch {
	case resp.StatusCode == http.StatusNotFound, resp.StatusCode == http.StatusGone:
		return ErrGone
	case resp.StatusCode >= 300:
		return fmt.Errorf("push: service answered %s", resp.Status)
	}
	return nil
}

// ValidEndpoint reports whether raw is a real push service. The server posts
// to this address, so anything else could reach machines it should not.
func ValidEndpoint(raw string) bool {
	u, err := url.Parse(raw)
	if err != nil || u.Scheme != "https" || u.User != nil || u.Port() != "" {
		return false
	}
	host := strings.ToLower(u.Hostname())
	return host == "fcm.googleapis.com" || host == "web.push.apple.com" ||
		strings.HasSuffix(host, ".push.services.mozilla.com") ||
		strings.HasSuffix(host, ".notify.windows.com")
}
