// Package config reads the server's settings from the environment.
// Secrets only ever arrive this way: never from a file in the repo.
package config

import (
	"errors"
	"os"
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
	// VAPIDPublicKey and VAPIDPrivateKey sign notifications (`server -vapid` makes a pair).
	VAPIDPublicKey, VAPIDPrivateKey string
	// SiteURL is the public address, given to push services as the contact.
	SiteURL string
	// AnthropicKey pays for plans made by AI. Without it the app works the same, minus that button.
	AnthropicKey string
	// TrustProxy means nginx is the only way in, so the client address comes
	// from X-Forwarded-For instead of the socket.
	TrustProxy bool
}

// defaultPeople fits on a small server: photos take up to 12 MB per person.
const defaultPeople = 500

// FromEnv builds a Config from environment variables. Everything is required
// except PORT (default 8080), TRUST_PROXY (default false), MAX_PEOPLE, CONTACT
// and ANTHROPIC_API_KEY.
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
	case c.VAPIDPublicKey == "" || c.VAPIDPrivateKey == "":
		return Config{}, errors.New("VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are required: run `server -vapid` once to make them")
	case !strings.HasPrefix(c.SiteURL, "https://"):
		return Config{}, errors.New("SITE_URL is required and must start with https://")
	}
	return c, nil
}
