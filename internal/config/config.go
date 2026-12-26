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
	// InviteCode lets a new person in.
	InviteCode string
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

const minInviteCode = 12

// FromEnv builds a Config from environment variables. Everything is required
// except PORT (default 8080), TRUST_PROXY (default false) and ANTHROPIC_API_KEY.
func FromEnv() (Config, error) {
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	if _, err := strconv.Atoi(port); err != nil {
		return Config{}, errors.New("PORT must be a number")
	}
	c := Config{
		Addr:            ":" + port,
		DatabaseURL:     os.Getenv("DATABASE_URL"),
		InviteCode:      os.Getenv("INVITE_CODE"),
		VAPIDPublicKey:  os.Getenv("VAPID_PUBLIC_KEY"),
		VAPIDPrivateKey: os.Getenv("VAPID_PRIVATE_KEY"),
		SiteURL:         os.Getenv("SITE_URL"),
		AnthropicKey:    os.Getenv("ANTHROPIC_API_KEY"),
		TrustProxy:      os.Getenv("TRUST_PROXY") == "true",
	}
	switch {
	case c.DatabaseURL == "":
		return Config{}, errors.New("DATABASE_URL is required")
	case len(c.InviteCode) < minInviteCode:
		return Config{}, errors.New("INVITE_CODE is required and must have at least 12 characters")
	case c.VAPIDPublicKey == "" || c.VAPIDPrivateKey == "":
		return Config{}, errors.New("VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are required: run `server -vapid` once to make them")
	case !strings.HasPrefix(c.SiteURL, "https://"):
		return Config{}, errors.New("SITE_URL is required and must start with https://")
	}
	return c, nil
}
