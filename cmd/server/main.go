// Command server runs Dimmer: the JSON API under /api and the embedded web
// app everywhere else.
//
// `server -healthcheck` asks a running server for /api/health and exits 0 or
// 1. The container image has no curl, so Docker's health check uses this.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"syscall"
	"time"
	_ "time/tzdata" // reminders need time zones, and the image has none

	webpush "github.com/SherClockHolmes/webpush-go"

	"github.com/tanialapalelo/dimmer/internal/account"
	"github.com/tanialapalelo/dimmer/internal/config"
	"github.com/tanialapalelo/dimmer/internal/database"
	"github.com/tanialapalelo/dimmer/internal/goals"
	"github.com/tanialapalelo/dimmer/internal/httpapi"
	"github.com/tanialapalelo/dimmer/internal/planner"
	"github.com/tanialapalelo/dimmer/internal/push"
	"github.com/tanialapalelo/dimmer/internal/reminder"
	"github.com/tanialapalelo/dimmer/web"
)

// version is the running build. The Docker build sets it with
// -ldflags "-X main.version=..."; it stays "dev" for go run and tests.
var version = "dev"

func main() {
	healthcheck := flag.Bool("healthcheck", false, "check a running server's /api/health and exit")
	vapid := flag.Bool("vapid", false, "print a new key pair for signing notifications and exit")
	flag.Parse()

	if *vapid {
		private, public, err := webpush.GenerateVAPIDKeys()
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		fmt.Printf("VAPID_PUBLIC_KEY=%s\nVAPID_PRIVATE_KEY=%s\n", public, private)
		return
	}

	if *healthcheck {
		os.Exit(runHealthcheck())
	}

	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	if err := run(logger); err != nil {
		logger.Error("server stopped", "err", err)
		os.Exit(1)
	}
}

func run(logger *slog.Logger) error {
	cfg, err := config.FromEnv()
	if err != nil {
		return err
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	if cfg.Contact == "" && !cfg.Local() {
		logger.Warn("CONTACT is not set: people can't see who to ask about their data")
	}

	pool, err := database.Open(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()

	if err := database.Migrate(ctx, pool); err != nil {
		return err
	}

	goalService := goals.New(pool, time.Now)
	if err := goalService.DateSteps(ctx); err != nil {
		return err
	}
	if cfg.VAPIDPublicKey == "" {
		if cfg.VAPIDPublicKey, cfg.VAPIDPrivateKey, err = push.Keys(ctx, pool); err != nil {
			return err
		}
	}
	contact := cfg.SiteURL
	if cfg.Local() {
		contact = "https://dimmer.example" // some push services refuse localhost
	}
	sender := push.NewSender(cfg.VAPIDPublicKey, cfg.VAPIDPrivateKey, contact, &http.Client{
		Timeout: 10 * time.Second,
		// A push service never redirects, so a redirect is a way to somewhere else.
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	})
	reminders := reminder.New(pool, goalService, sender, time.Now)

	var plans httpapi.Planner
	if cfg.AnthropicKey != "" {
		plans = planner.New(cfg.AnthropicKey, time.Now)
	}

	srv := &http.Server{
		Addr: cfg.Addr,
		Handler: httpapi.New(httpapi.Deps{
			DB: pool, Accounts: account.New(pool, cfg.MaxPeople, time.Now), Goals: goalService,
			Subscriptions: push.NewStore(pool), Reminders: reminders, Planner: plans, Quota: planner.NewQuota(pool, time.Now), PushKey: cfg.VAPIDPublicKey,
			Static: web.Dist(), SiteURL: cfg.SiteURL, Local: cfg.Local(), Contact: cfg.Contact, CountID: cfg.CountID, Logger: logger, Version: version, TrustProxy: cfg.TrustProxy,
		}),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       120 * time.Second,
		MaxHeaderBytes:    64 << 10,
	}

	remindersDone := make(chan struct{})
	go func() {
		defer close(remindersDone)
		remind(ctx, reminders, logger)
	}()

	errCh := make(chan error, 1)
	go func() {
		logger.Info("listening", "addr", cfg.Addr, "open", cfg.SiteURL)
		errCh <- srv.ListenAndServe()
	}()

	select {
	case err := <-errCh:
		if !errors.Is(err, http.ErrServerClosed) {
			return err
		}
		return nil
	case <-ctx.Done():
	}

	logger.Info("shutting down")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	err = srv.Shutdown(shutdownCtx)
	<-remindersDone // the pool closes after this returns
	return err
}

// remind sends due reminders every minute until ctx ends.
func remind(ctx context.Context, s *reminder.Service, logger *slog.Logger) {
	ticker := time.NewTicker(time.Minute)
	defer ticker.Stop()
	for {
		if err := s.Tick(ctx); err != nil && ctx.Err() == nil {
			logger.Error("reminders", "err", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func runHealthcheck() int {
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	if _, err := strconv.Atoi(port); err != nil {
		fmt.Fprintln(os.Stderr, "PORT must be a number")
		return 1
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	url := "http://127.0.0.1:" + port + "/api/health"
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil) //nolint:gosec // G704: fixed loopback host, numeric port
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		return 1
	}
	resp, err := http.DefaultClient.Do(req) //nolint:gosec // G704: same request as above
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		return 1
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		fmt.Fprintln(os.Stderr, "health:", resp.Status)
		return 1
	}
	return 0
}
