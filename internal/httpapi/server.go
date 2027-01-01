// Package httpapi turns HTTP requests into calls on services and writes JSON
// back. Rules live in the services; handlers parse, call and respond.
package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"io/fs"
	"log/slog"
	"net"
	"net/http"
	"net/netip"
	"strings"
	"sync"
	"time"

	"github.com/jackc/pgx/v5/pgconn"

	"github.com/tanialapalelo/dimmer/internal/account"
	"github.com/tanialapalelo/dimmer/internal/goals"
	"github.com/tanialapalelo/dimmer/internal/planner"
	"github.com/tanialapalelo/dimmer/internal/push"
	"github.com/tanialapalelo/dimmer/internal/ratelimit"
	"github.com/tanialapalelo/dimmer/internal/reminder"
)

// Pinger reports whether the database is reachable.
type Pinger interface {
	Ping(ctx context.Context) error
}

// Planner suggests how to break a goal into steps.
type Planner interface {
	Plan(ctx context.Context, in planner.Request) (planner.Plan, error)
}

// Deps are the things the handlers need.
type Deps struct {
	DB            Pinger
	Accounts      *account.Service
	Goals         *goals.Service
	Subscriptions *push.Store
	Reminders     *reminder.Service
	Planner       Planner // nil when no API key is set
	Quota         *planner.Quota
	// PushKey is the public VAPID key the browser subscribes with.
	PushKey string
	Static  fs.FS  // the built web app; nil or empty serves a placeholder page
	SiteURL string // the public address, for search engines and shared links
	Local   bool   // only for the computer it runs on, without https
	Contact string // a public link for questions, or empty
	CountID string // the website in Umami; empty counts nothing
	Logger  *slog.Logger
	Version string
	// TrustProxy reads the client address from X-Forwarded-For (set it only
	// when nginx is the sole way in).
	TrustProxy bool

	// Each of these counts per person.
	testLimit, requestLimit, changeLimit, photoLimit, exportLimit, calendarLimit *ratelimit.Limiter
	planLimit                                                                    *ratelimit.Limiter // per address: new boards must not use up the plans of everyone
	proxyWarning                                                                 *sync.Once
	exporting, uploading                                                         chan struct{}
}

const (
	sessionCookie = "__Host-session"
	localCookie   = "session" // Safari keeps no secure cookie from http://localhost
	maxJSON       = 64 << 10  // a full board with words on every photo
)

// Everything comes from this site, and nothing may embed it. Photos picked on
// the phone are previewed from blob: addresses.
const contentPolicy = "default-src 'self'; img-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"

// New returns the root handler: /api/* for the API, everything else for the web app.
func New(d Deps) http.Handler {
	if d.Logger == nil {
		d.Logger = slog.Default()
	}
	d.testLimit = ratelimit.New(4, 10*time.Minute)
	// Far more than a person can tap, and too little for a script to do harm.
	d.requestLimit = ratelimit.New(600, time.Minute)
	d.changeLimit = ratelimit.New(120, time.Minute)
	d.photoLimit = ratelimit.New(40, time.Hour)
	d.exportLimit = ratelimit.New(6, time.Hour)
	d.planLimit = ratelimit.New(3*planner.PerPerson, 24*time.Hour)
	d.calendarLimit = ratelimit.New(60, time.Hour) // calendar apps look a few times a day
	d.proxyWarning = new(sync.Once)
	d.exporting = make(chan struct{}, 1)
	d.uploading = make(chan struct{}, 8)

	private := http.NewServeMux()
	private.HandleFunc("GET /api/me", d.me)
	private.HandleFunc("PUT /api/timezone", d.setTimezone)
	private.HandleFunc("POST /api/restore-link", d.newRestoreLink)
	private.HandleFunc("POST /api/sign-out-others", d.signOutOthers)
	private.HandleFunc("POST /api/sign-out", d.signOut)
	private.HandleFunc("DELETE /api/me", d.deleteAccount)
	private.HandleFunc("GET /api/export", d.export)
	private.HandleFunc("PUT /api/language", d.setLanguage)
	private.HandleFunc("GET /api/goals", d.listGoals)
	private.HandleFunc("POST /api/goals", d.createGoal)
	private.HandleFunc("PUT /api/goals/order", d.reorderGoals)
	private.HandleFunc("PUT /api/goals/{id}", d.updateGoal)
	private.HandleFunc("DELETE /api/goals/{id}", d.deleteGoal)
	private.HandleFunc("GET /api/goals/{id}/photo", d.getPhoto)
	private.HandleFunc("PUT /api/goals/{id}/photo", d.setPhoto)
	private.HandleFunc("POST /api/goals/{id}/done", d.markDone)
	private.HandleFunc("DELETE /api/goals/{id}/done", d.undoDone)
	private.HandleFunc("POST /api/goals/{id}/not-today", d.notToday)
	private.HandleFunc("POST /api/goals/{id}/move", d.move)
	private.HandleFunc("POST /api/goals/{id}/amounts", d.addAmount)
	private.HandleFunc("POST /api/goals/{id}/reached", d.setReached)
	private.HandleFunc("DELETE /api/goals/{id}/reached", d.setReached)
	private.HandleFunc("PUT /api/goals/{id}/note", d.setNote)
	private.HandleFunc("POST /api/calendar-link", d.newCalendarLink)
	private.HandleFunc("DELETE /api/calendar-link", d.endCalendarLink)
	private.HandleFunc("PUT /api/break", d.startBreak)
	private.HandleFunc("DELETE /api/break", d.endBreak)
	private.HandleFunc("PUT /api/pace", d.setPace)
	private.HandleFunc("PUT /api/goals/{id}/pieces", d.setPieces)
	private.HandleFunc("POST /api/pieces/{id}/done", d.tickPiece)
	private.HandleFunc("DELETE /api/pieces/{id}/done", d.tickPiece)
	private.HandleFunc("PUT /api/pieces/{id}/date", d.dateStep)
	private.HandleFunc("POST /api/plan", d.plan)
	private.HandleFunc("GET /api/todos", d.listTodos)
	private.HandleFunc("POST /api/todos", d.addTodo)
	private.HandleFunc("DELETE /api/todos/{id}", d.deleteTodo)
	private.HandleFunc("POST /api/todos/{id}/done", d.tickTodo)
	private.HandleFunc("DELETE /api/todos/{id}/done", d.tickTodo)
	private.HandleFunc("POST /api/checkins", d.checkIn)
	private.HandleFunc("GET /api/review", d.review)
	private.HandleFunc("PUT /api/preferences", d.setPreferences)
	private.HandleFunc("GET /api/board", d.board)
	private.HandleFunc("PUT /api/board", d.arrangeBoard)
	private.HandleFunc("GET /api/board/photos/{id}", d.getBoardPhoto)
	private.HandleFunc("PUT /api/board/photos/{id}", d.addBoardPhoto)
	private.HandleFunc("DELETE /api/board/photos/{id}", d.deleteBoardPhoto)
	private.HandleFunc("GET /api/steps", d.history)
	private.HandleFunc("GET /api/streak", d.streak)
	private.HandleFunc("POST /api/push-subscriptions", d.saveSubscription)
	private.HandleFunc("DELETE /api/push-subscriptions", d.removeSubscription)
	private.HandleFunc("POST /api/push-test", d.pushTest)
	private.HandleFunc("POST /api/reminders/{id}/answer", d.answer)
	private.HandleFunc("/api/", func(w http.ResponseWriter, _ *http.Request) {
		writeError(w, http.StatusNotFound, "not_found", "no such API route")
	})

	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", handleHealth(d))
	mux.HandleFunc("POST /api/join", d.join)
	mux.HandleFunc("POST /api/restore", d.restore)
	mux.HandleFunc("GET /api/calendar/{file}", d.calendar) // the secret in the address opens it
	mux.Handle("/api/", d.requireSession(private))         // new routes are private unless listed above
	mux.Handle("/", spaHandler(d.Static, d.SiteURL, d.Contact, d.CountID, d.Planner != nil))

	return securityHeaders(http.NewCrossOriginProtection().Handler(mux))
}

type userKey struct{}

func (d Deps) requireSession(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		c, err := r.Cookie(sessionCookie)
		if d.Local && err != nil {
			c, err = r.Cookie(localCookie)
		}
		if err != nil {
			writeError(w, http.StatusUnauthorized, "no_session", "There is no board on this phone yet.")
			return
		}
		u, err := d.Accounts.User(r.Context(), c.Value)
		if err != nil {
			d.fail(w, r, err)
			return
		}
		now := time.Now()
		if !d.requestLimit.Allow(u.ID, now) || (r.Method != http.MethodGet && !d.changeLimit.Allow(u.ID, now)) {
			writeError(w, http.StatusTooManyRequests, "slow_down", "That was a lot at once. Wait a minute and try again.")
			return
		}
		if u.Renewed {
			d.setSession(w, c.Value)
		}
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), userKey{}, u)))
	})
}

func user(r *http.Request) account.User {
	return r.Context().Value(userKey{}).(account.User)
}

// fail maps a service error to a response. Anything unexpected is logged, and
// the visitor only learns that it was the server's fault.
func (d Deps) fail(w http.ResponseWriter, r *http.Request, err error) {
	var invalid *goals.InvalidError
	var tooBig *http.MaxBytesError
	var db *pgconn.PgError
	switch {
	case errors.As(err, &invalid):
		writeJSON(w, http.StatusBadRequest, errorBody{Error: "invalid", Message: invalid.Message, Field: invalid.Field})
	case errors.As(err, &tooBig):
		writeError(w, http.StatusRequestEntityTooLarge, "too_large", "That's too large to save.")
	case errors.Is(err, errBadJSON):
		writeError(w, http.StatusBadRequest, "bad_request", "The request could not be read.")
	case errors.Is(err, account.ErrNoSession):
		writeError(w, http.StatusUnauthorized, "no_session", "This link or session no longer works.")
	case errors.Is(err, account.ErrTooMany):
		writeError(w, http.StatusTooManyRequests, "slow_down", "Too many tries. Wait 15 minutes and try again.")
	case errors.Is(err, account.ErrJoins):
		writeError(w, http.StatusTooManyRequests, "slow_down", "Many new boards were just made from this network. Try again later.")
	case errors.Is(err, account.ErrFull):
		writeError(w, http.StatusForbidden, "full", "Dimmer has no room for more people right now.")
	case errors.Is(err, account.ErrTimezone):
		writeError(w, http.StatusBadRequest, "bad_timezone", "That time zone isn't known.")
	case errors.Is(err, account.ErrBoard):
		writeError(w, http.StatusBadRequest, "bad_preferences", "Pick a time, and keep each sentence under 61 characters.")
	case errors.Is(err, goals.ErrNotFound), errors.Is(err, reminder.ErrNotFound):
		writeError(w, http.StatusNotFound, "not_found", "That no longer exists.")
	case errors.Is(err, goals.ErrOrder):
		writeError(w, http.StatusBadRequest, "bad_order", "Your goals changed. Reload and try again.")
	case errors.Is(err, goals.ErrTooMany):
		writeError(w, http.StatusConflict, "too_many_goals", "You have 20 goals, which is the most you can keep.")
	case errors.Is(err, goals.ErrTooManyTodos):
		writeError(w, http.StatusConflict, "too_many_todos", "That's a lot of to-dos. Finish or remove a few first.")
	case errors.Is(err, goals.ErrPhoto):
		writeError(w, http.StatusUnsupportedMediaType, "bad_photo", "That photo couldn't be saved. Try a different one.")
	case errors.Is(err, goals.ErrPhotos):
		writeError(w, http.StatusConflict, "too_many_photos", "Your photos take up all the room there is. Delete one first.")
	case errors.Is(err, goals.ErrPhotosFull):
		d.Logger.Warn("no room for more photos", "limit_bytes", goals.MaxAllPhotosBytes)
		writeError(w, http.StatusInsufficientStorage, "photos_full", "Dimmer has no room for more photos right now. The photos from Dimmer still work.")
	case errors.Is(err, goals.ErrBoardPhotos):
		writeError(w, http.StatusConflict, "too_many_photos", "Your board holds 30 photos of your own. Delete one first.")
	case errors.Is(err, goals.ErrPins):
		writeError(w, http.StatusBadRequest, "bad_board", "The board couldn't be saved. Reload and try again.")
	case errors.Is(err, push.ErrInvalid):
		writeError(w, http.StatusBadRequest, "bad_subscription", "This browser's notifications aren't supported.")
	case errors.Is(err, reminder.ErrAnswer):
		writeError(w, http.StatusBadRequest, "bad_answer", "The answer must be done, low or later.")
	case errors.As(err, &db) && db.Code == "22021":
		// Text with a character the database can't hold, which no app sends.
		writeError(w, http.StatusBadRequest, "bad_request", "The request could not be read.")
	case errors.Is(err, context.Canceled):
		// The visitor left; there is nobody to answer.
	default:
		d.Logger.Error("request failed", "method", r.Method, "route", r.Pattern, "err", err)
		writeError(w, http.StatusInternalServerError, "server_error", "Something went wrong on our side. Try again.")
	}
}

// errorBody is the shape of every API error response.
type errorBody struct {
	Error   string `json:"error"`
	Message string `json:"message"`
	Field   string `json:"field,omitempty"`
}

var errBadJSON = errors.New("httpapi: unreadable JSON")

func readJSON(w http.ResponseWriter, r *http.Request, v any) error {
	err := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxJSON)).Decode(v)
	var tooBig *http.MaxBytesError
	if err == nil || errors.As(err, &tooBig) {
		return err
	}
	return errBadJSON
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeError(w http.ResponseWriter, status int, code, message string) {
	writeJSON(w, status, errorBody{Error: code, Message: message})
}

func securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Content-Security-Policy", contentPolicy)
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Cross-Origin-Opener-Policy", "same-origin")
		if strings.HasPrefix(r.URL.Path, "/api/") {
			h.Set("X-Robots-Tag", "noindex")
			h.Set("Cross-Origin-Resource-Policy", "same-origin")
		}
		h.Set("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
		next.ServeHTTP(w, r)
	})
}

// clientIP is the address rate limits count. Behind nginx, the last
// X-Forwarded-For entry is the one nginx itself added. An IPv6 address counts
// as its /64 network, because one home can use every address in it.
func (d Deps) clientIP(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	addr, _ := netip.ParseAddr(host)
	if !d.TrustProxy && r.Header.Get("X-Forwarded-For") != "" && d.proxyWarning != nil {
		d.proxyWarning.Do(func() {
			d.Logger.Warn("requests come through a proxy, but TRUST_PROXY is off: all visitors share one limit for new boards and wrong links")
		})
	}
	if d.TrustProxy {
		parts := strings.Split(r.Header.Get("X-Forwarded-For"), ",")
		if forwarded, err := netip.ParseAddr(strings.TrimSpace(parts[len(parts)-1])); err == nil {
			addr = forwarded
		}
	}
	addr = addr.Unmap()
	if addr.Is6() {
		return netip.PrefixFrom(addr.WithZone(""), 64).Masked().String()
	}
	return addr.String()
}
