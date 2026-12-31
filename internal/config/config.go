// Package config reads the server's settings from the environment.
// Secrets only ever arrive this way: never from a file in the repo.
package config

import (
	"errors"
	"net/url"
	"os"
	"regexp"
	"strconv"
	"strings"
)

// Config holds every setting the server needs to start.
type Config struct {
	// Addr is the address the HTTP server listens on, e.g. ":8080".
	Addr string
	// DatabaseURL is a Postgres connection string.
	DatabaseURL string
	// MaxPeople is how many boards there can be. At 0 nobody new gets in, and those who have a board stay.
	MaxPeople int
	// Contact is a link for questions about privacy, https:// or mailto:. It is public.
	Contact string
	// CountID is the website in Umami; empty counts nothing. It is public.
	CountID string
	// VAPIDPublicKey and VAPIDPrivateKey sign notifications (`server -vapid` makes a pair).
	// Without them the server makes its own and keeps them in the database.
	VAPIDPublicKey, VAPIDPrivateKey string
	// SiteURL is the public address, given to push services as the contact. On
	// one's own computer it may be http://localhost.
	SiteURL string
	// AnthropicKey pays for plans made by AI. Without it the app works the same, minus that button.
	AnthropicKey string
	// TrustProxy means nginx is the only way in, so the client address comes
	// from X-Forwarded-For instead of the socket.
	TrustProxy bool
}

// defaultPeople fits on a small server: photos take up to 12 MB per person.
const defaultPeople = 500

var uuid = regexp.MustCompile(`^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$`)

// FromEnv builds a Config from environment variables. Everything is required
// except PORT (default 8080), TRUST_PROXY (default false), MAX_PEOPLE, CONTACT,
// UMAMI_WEBSITE_ID, ANTHROPIC_API_KEY and the two VAPID keys, which come together or not at all.
func FromEnv() (Config, error) {
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	if _, err := strconv.Atoi(port); err != nil {
		return Config{}, errors.New("PORT must be a number")
	}
	people := defaultPeople
	if set := os.Getenv("MAX_PEOPLE"); set != "" {
		var err error
		if people, err = strconv.Atoi(set); err != nil || people < 0 {
			return Config{}, errors.New("MAX_PEOPLE must be a number, 0 or more")
		}
	}
	c := Config{
		Addr:            ":" + port,
		DatabaseURL:     os.Getenv("DATABASE_URL"),
		MaxPeople:       people,
		Contact:         os.Getenv("CONTACT"),
		CountID:         os.Getenv("UMAMI_WEBSITE_ID"),
		VAPIDPublicKey:  os.Getenv("VAPID_PUBLIC_KEY"),
		VAPIDPrivateKey: os.Getenv("VAPID_PRIVATE_KEY"),
		SiteURL:         os.Getenv("SITE_URL"),
		AnthropicKey:    os.Getenv("ANTHROPIC_API_KEY"),
		TrustProxy:      os.Getenv("TRUST_PROXY") == "true",
	}
	switch {
	case c.DatabaseURL == "":
		return Config{}, errors.New("DATABASE_URL is required")
	case c.Contact != "" && !strings.HasPrefix(c.Contact, "https://") && !strings.HasPrefix(c.Contact, "mailto:"):
		return Config{}, errors.New("CONTACT must be an address that starts with https:// or mailto: in full")
	case c.CountID != "" && !uuid.MatchString(c.CountID):
		return Config{}, errors.New("UMAMI_WEBSITE_ID must be the id Umami shows for the website, such as 01234567-89ab-cdef-0123-456789abcdef")
	case (c.VAPIDPublicKey == "") != (c.VAPIDPrivateKey == ""):
		return Config{}, errors.New("VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY belong together: set both, or neither")
	case !strings.HasPrefix(c.SiteURL, "https://") && !c.Local():
		return Config{}, errors.New("SITE_URL is required and must start with https://, or be http://localhost for your own computer")
	}
	return c, nil
}

// Local reports whether this Dimmer is only for the computer it runs on.
func (c Config) Local() bool {
	u, err := url.Parse(c.SiteURL)
	return err == nil && u.Scheme == "http" && u.Hostname() == "localhost"
}
