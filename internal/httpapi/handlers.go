package httpapi

import (
	"bytes"
	"context"
	"errors"
	"io"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/tanialapalelo/dimmer/internal/account"
	"github.com/tanialapalelo/dimmer/internal/calendar"
	"github.com/tanialapalelo/dimmer/internal/goals"
	"github.com/tanialapalelo/dimmer/internal/planner"
	"github.com/tanialapalelo/dimmer/internal/push"
)

func (d Deps) setSession(w http.ResponseWriter, token string) {
	d.cookie(w, token, int(account.SessionLife.Seconds()))
}

func (d Deps) cookie(w http.ResponseWriter, token string, maxAge int) {
	c := &http.Cookie{Name: sessionCookie, Value: token, Path: "/", MaxAge: maxAge, HttpOnly: true, Secure: true, SameSite: http.SameSiteLaxMode} //nolint:gosec // G124: secure, except for the extra one below on http://localhost
	http.SetCookie(w, c)
	if d.Local {
		c.Name, c.Secure = localCookie, false
		http.SetCookie(w, c)
	}
}

func (d Deps) join(w http.ResponseWriter, r *http.Request) {
	in := struct{ Timezone, Language string }{Language: "en"}
	if err := readJSON(w, r, &in); err != nil {
		d.fail(w, r, err)
		return
	}
	session, restore, err := d.Accounts.Join(r.Context(), d.clientIP(r), in.Timezone, in.Language)
	if err != nil {
		d.fail(w, r, err)
		return
	}
	d.setSession(w, session)
	writeJSON(w, http.StatusOK, map[string]string{"restore": restore})
}

func (d Deps) restore(w http.ResponseWriter, r *http.Request) {
	var in struct{ Restore string }
	if err := readJSON(w, r, &in); err != nil {
		d.fail(w, r, err)
		return
	}
	session, err := d.Accounts.Restore(r.Context(), d.clientIP(r), in.Restore)
	if err != nil {
		d.fail(w, r, err)
		return
	}
	d.setSession(w, session)
	w.WriteHeader(http.StatusNoContent)
}

func (d Deps) newRestoreLink(w http.ResponseWriter, r *http.Request) {
	token, err := d.Accounts.NewRestoreLink(r.Context(), user(r).ID)
	if err != nil {
		d.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"restore": token})
}

func (d Deps) signOutOthers(w http.ResponseWriter, r *http.Request) {
	token, err := d.Accounts.SignOutOthers(r.Context(), user(r))
	if err != nil {
		d.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"restore": token})
}

func (d Deps) signOut(w http.ResponseWriter, r *http.Request) {
	if err := d.Accounts.SignOut(r.Context(), user(r)); err != nil {
		d.fail(w, r, err)
		return
	}
	d.leave(w)
}

func (d Deps) deleteAccount(w http.ResponseWriter, r *http.Request) {
	if err := d.Accounts.Delete(r.Context(), user(r).ID); err != nil {
		d.fail(w, r, err)
		return
	}
	d.leave(w)
}

// leave makes the browser forget the session and the photos it kept.
func (d Deps) leave(w http.ResponseWriter) {
	d.cookie(w, "", -1)
	w.Header().Set("Clear-Site-Data", `"cache"`)
	w.WriteHeader(http.StatusNoContent)
}

func (d Deps) export(w http.ResponseWriter, r *http.Request) {
	if !d.exportLimit.Allow(user(r).ID, time.Now()) {
		writeError(w, http.StatusTooManyRequests, "slow_down", "That's enough copies for now. Try again in an hour.")
		return
	}
	select { // one at a time: each copy is built in memory
	case d.exporting <- struct{}{}:
		defer func() { <-d.exporting }()
	case <-r.Context().Done():
		return
	}
	var file bytes.Buffer // complete before the first byte goes out, so half a file is never mistaken for a whole one
	if err := d.Accounts.Export(r.Context(), user(r).ID, &file); err != nil {
		d.fail(w, r, err)
		return
	}
	w.Header().Set("Content-Type", "application/zip")
	w.Header().Set("Content-Disposition", `attachment; filename="dimmer.zip"`)
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(file.Bytes()) //nolint:gosec // G705: a zip file, sent as a download with nosniff
}

func (d Deps) setLanguage(w http.ResponseWriter, r *http.Request) {
	var in struct{ Language string }
	if err := readJSON(w, r, &in); err != nil {
		d.fail(w, r, err)
		return
	}
	d.done(w, r, d.Accounts.SetLanguage(r.Context(), user(r).ID, in.Language))
}

func (d Deps) removeSubscription(w http.ResponseWriter, r *http.Request) {
	var in struct{ Endpoint string }
	if err := readJSON(w, r, &in); err != nil {
		d.fail(w, r, err)
		return
	}
	d.done(w, r, d.Subscriptions.Remove(r.Context(), user(r).ID, in.Endpoint))
}

func (d Deps) me(w http.ResponseWriter, r *http.Request) {
	breakUntil, err := d.Goals.BreakUntil(r.Context(), user(r).ID)
	if err != nil {
		d.fail(w, r, err)
		return
	}
	asksPace, err := d.Goals.AsksPace(r.Context(), user(r).ID)
	if err != nil {
		d.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"calendar": user(r).Calendar, "breakUntil": breakUntil, "asksPace": asksPace, "timezone": user(r).Timezone, "pushKey": d.PushKey, "remindAt": user(r).RemindAt, "boardLines": user(r).BoardLines, "ai": d.Planner != nil, "language": user(r).Language})
}

func (d Deps) setPace(w http.ResponseWriter, r *http.Request) {
	var in struct{ Pace string }
	if err := readJSON(w, r, &in); err != nil {
		d.fail(w, r, err)
		return
	}
	d.done(w, r, d.Goals.SetPace(r.Context(), user(r).ID, in.Pace))
}

func (d Deps) setPreferences(w http.ResponseWriter, r *http.Request) {
	var in struct {
		RemindAt   string
		BoardLines []string
	}
	if err := readJSON(w, r, &in); err != nil {
		d.fail(w, r, err)
		return
	}
	d.done(w, r, d.Accounts.SetPreferences(r.Context(), user(r).ID, in.RemindAt, in.BoardLines))
}

func (d Deps) setTimezone(w http.ResponseWriter, r *http.Request) {
	var in struct{ Timezone string }
	if err := readJSON(w, r, &in); err != nil {
		d.fail(w, r, err)
		return
	}
	d.done(w, r, d.Accounts.SetTimezone(r.Context(), user(r).ID, in.Timezone))
}

func (d Deps) listGoals(w http.ResponseWriter, r *http.Request) {
	list, err := d.Goals.List(r.Context(), user(r).ID)
	if err != nil {
		d.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, append([]goals.Goal{}, list...)) // [] instead of null
}

func (d Deps) createGoal(w http.ResponseWriter, r *http.Request) {
	var in goals.Input
	if err := readJSON(w, r, &in); err != nil {
		d.fail(w, r, err)
		return
	}
	g, err := d.Goals.Create(r.Context(), user(r).ID, in)
	if err != nil {
		d.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, g)
}

func (d Deps) updateGoal(w http.ResponseWriter, r *http.Request) {
	var in goals.Input
	if err := readJSON(w, r, &in); err != nil {
		d.fail(w, r, err)
		return
	}
	g, err := d.Goals.Update(r.Context(), user(r).ID, pathID(r), in)
	if err != nil {
		d.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, g)
}

func (d Deps) deleteGoal(w http.ResponseWriter, r *http.Request) {
	d.done(w, r, d.Goals.Delete(r.Context(), user(r).ID, pathID(r)))
}

func (d Deps) reorderGoals(w http.ResponseWriter, r *http.Request) {
	var in struct{ IDs []string }
	if err := readJSON(w, r, &in); err != nil {
		d.fail(w, r, err)
		return
	}
	d.done(w, r, d.Goals.Reorder(r.Context(), user(r).ID, in.IDs))
}

func (d Deps) getPhoto(w http.ResponseWriter, r *http.Request) {
	d.sendPhoto(w, r, d.Goals.Photo)
}

func (d Deps) setPhoto(w http.ResponseWriter, r *http.Request) {
	d.savePhoto(w, r, d.Goals.SetPhoto)
}

func (d Deps) getBoardPhoto(w http.ResponseWriter, r *http.Request) {
	d.sendPhoto(w, r, d.Goals.BoardPhoto)
}

func (d Deps) addBoardPhoto(w http.ResponseWriter, r *http.Request) {
	d.savePhoto(w, r, d.Goals.AddBoardPhoto)
}

func (d Deps) deleteBoardPhoto(w http.ResponseWriter, r *http.Request) {
	d.done(w, r, d.Goals.DeleteBoardPhoto(r.Context(), user(r).ID, pathID(r)))
}

func (d Deps) sendPhoto(w http.ResponseWriter, r *http.Request, read func(ctx context.Context, userID, id string) ([]byte, error)) {
	data, err := read(r.Context(), user(r).ID, pathID(r))
	if err != nil {
		d.fail(w, r, err)
		return
	}
	w.Header().Set("Content-Type", "image/jpeg")
	// The address changes with the photo, so a copy never goes stale.
	w.Header().Set("Cache-Control", "private, max-age=31536000, immutable")
	_, _ = w.Write(data) //nolint:gosec // G705: only checked JPEGs are stored, sent as image/jpeg with nosniff
}

func (d Deps) savePhoto(w http.ResponseWriter, r *http.Request, save func(ctx context.Context, userID, id string, data []byte) error) {
	if !d.photoLimit.Allow(user(r).ID, time.Now()) {
		writeError(w, http.StatusTooManyRequests, "slow_down", "That's enough photos for now. Try again in an hour.")
		return
	}
	select { // a few at a time: each photo is held in memory until it is saved
	case d.uploading <- struct{}{}:
		defer func() { <-d.uploading }()
	case <-time.After(20 * time.Second): // the server stops reading after 30
		writeError(w, http.StatusServiceUnavailable, "busy", "Many photos are being saved right now. Try again in a minute.")
		return
	}
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, goals.MaxPhotoBytes))
	if err != nil {
		d.fail(w, r, err)
		return
	}
	d.done(w, r, save(r.Context(), user(r).ID, pathID(r), data))
}

func (d Deps) board(w http.ResponseWriter, r *http.Request) {
	b, err := d.Goals.Board(r.Context(), user(r).ID)
	if err != nil {
		d.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, b)
}

func (d Deps) arrangeBoard(w http.ResponseWriter, r *http.Request) {
	var in struct{ Pins []goals.Pin }
	if err := readJSON(w, r, &in); err != nil {
		d.fail(w, r, err)
		return
	}
	d.done(w, r, d.Goals.ArrangeBoard(r.Context(), user(r).ID, in.Pins))
}

func (d Deps) markDone(w http.ResponseWriter, r *http.Request) {
	var in struct{ Day, Level, PieceID string }
	if err := readJSON(w, r, &in); err != nil {
		d.fail(w, r, err)
		return
	}
	d.done(w, r, d.Goals.MarkDone(r.Context(), user(r).ID, pathID(r), in.Day, in.Level, in.PieceID))
}

func (d Deps) setReached(w http.ResponseWriter, r *http.Request) {
	d.done(w, r, d.Goals.SetReached(r.Context(), user(r).ID, pathID(r), r.Method == http.MethodPost))
}

func (d Deps) setNote(w http.ResponseWriter, r *http.Request) {
	var in struct{ Day, Note string }
	if err := readJSON(w, r, &in); err != nil {
		d.fail(w, r, err)
		return
	}
	d.done(w, r, d.Goals.SetNote(r.Context(), user(r).ID, pathID(r), in.Day, in.Note))
}

func (d Deps) newCalendarLink(w http.ResponseWriter, r *http.Request) {
	token, err := d.Accounts.NewCalendarLink(r.Context(), user(r).ID)
	if err != nil {
		d.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"calendar": token})
}

func (d Deps) endCalendarLink(w http.ResponseWriter, r *http.Request) {
	d.done(w, r, d.Accounts.EndCalendarLink(r.Context(), user(r).ID))
}

// calendar is read by calendar apps, which can't sign in: whoever has the
// address can read the plan, and nothing more.
func (d Deps) calendar(w http.ResponseWriter, r *http.Request) {
	token, ok := strings.CutSuffix(r.PathValue("file"), ".ics")
	if !ok {
		writeError(w, http.StatusNotFound, "not_found", "That no longer exists.")
		return
	}
	u, err := d.Accounts.CalendarUser(r.Context(), token)
	if errors.Is(err, account.ErrNoSession) {
		writeError(w, http.StatusNotFound, "not_found", "That no longer exists.")
		return
	}
	if err != nil {
		d.fail(w, r, err)
		return
	}
	now := time.Now()
	if !d.calendarLimit.Allow(u.ID, now) {
		writeError(w, http.StatusTooManyRequests, "slow_down", "That was a lot at once. Wait a minute and try again.")
		return
	}
	weeks, err := d.Goals.Upcoming(r.Context(), u.ID, calendar.Weeks)
	if err != nil {
		d.fail(w, r, err)
		return
	}
	loc, err := time.LoadLocation(u.Timezone)
	if err != nil {
		d.fail(w, r, err)
		return
	}
	w.Header().Set("Content-Type", "text/calendar; charset=utf-8")
	w.Header().Set("Content-Disposition", `inline; filename="dimmer.ics"`)
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(calendar.Write(weeks, u.RemindAt, loc, u.Language, now)) //nolint:gosec // G705: a calendar file, sent as one with nosniff
}

func (d Deps) startBreak(w http.ResponseWriter, r *http.Request) {
	var in struct{ Until string }
	if err := readJSON(w, r, &in); err != nil {
		d.fail(w, r, err)
		return
	}
	d.done(w, r, d.Goals.StartBreak(r.Context(), user(r).ID, in.Until))
}

func (d Deps) endBreak(w http.ResponseWriter, r *http.Request) {
	d.done(w, r, d.Goals.EndBreak(r.Context(), user(r).ID))
}

func (d Deps) notToday(w http.ResponseWriter, r *http.Request) {
	d.done(w, r, d.Goals.NotToday(r.Context(), user(r).ID, pathID(r)))
}

func (d Deps) move(w http.ResponseWriter, r *http.Request) {
	var in struct{ To string }
	if err := readJSON(w, r, &in); err != nil {
		d.fail(w, r, err)
		return
	}
	d.done(w, r, d.Goals.Move(r.Context(), user(r).ID, pathID(r), in.To))
}

func (d Deps) addAmount(w http.ResponseWriter, r *http.Request) {
	var in goals.Amount
	if err := readJSON(w, r, &in); err != nil {
		d.fail(w, r, err)
		return
	}
	d.done(w, r, d.Goals.AddAmount(r.Context(), user(r).ID, pathID(r), in))
}

func (d Deps) dateStep(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Date *string
		Own  bool
	}
	if err := readJSON(w, r, &in); err != nil {
		d.fail(w, r, err)
		return
	}
	d.done(w, r, d.Goals.DateStep(r.Context(), user(r).ID, pathID(r), in.Date, in.Own))
}

func (d Deps) setPieces(w http.ResponseWriter, r *http.Request) {
	var in struct{ Pieces []goals.PieceInput }
	if err := readJSON(w, r, &in); err != nil {
		d.fail(w, r, err)
		return
	}
	d.done(w, r, d.Goals.SetPieces(r.Context(), user(r).ID, pathID(r), in.Pieces))
}

func (d Deps) tickPiece(w http.ResponseWriter, r *http.Request) {
	d.done(w, r, d.Goals.TickPiece(r.Context(), user(r).ID, pathID(r), r.Method == http.MethodPost))
}

// plan asks AI for a suggestion. It saves nothing.
func (d Deps) plan(w http.ResponseWriter, r *http.Request) {
	if d.Planner == nil {
		writeError(w, http.StatusNotFound, "no_ai", "Planning with AI isn't set up here.")
		return
	}
	var in planner.Request
	if err := readJSON(w, r, &in); err != nil {
		d.fail(w, r, err)
		return
	}
	in, err := planner.Check(in) // first, so a mistake doesn't cost a plan
	if err != nil {
		d.fail(w, r, err)
		return
	}
	allowed := d.planLimit.Allow(d.clientIP(r), time.Now())
	if allowed {
		allowed, err = d.Quota.Take(r.Context(), user(r).ID)
	}
	if err != nil {
		d.fail(w, r, err)
		return
	}
	if !allowed {
		writeError(w, http.StatusTooManyRequests, "slow_down", "That's enough plans for today. Try again tomorrow, or write it yourself.")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 50*time.Second) // the server stops answering after 60
	defer cancel()
	p, err := d.Planner.Plan(ctx, in)
	if errors.Is(err, planner.ErrFailed) {
		if r.Context().Err() == nil {
			d.Logger.Error("plan", "err", err)
		}
		writeError(w, http.StatusBadGateway, "no_plan", "The plan couldn't be made right now. Try again, or write it yourself.")
		return
	}
	if err != nil {
		d.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, p)
}

func (d Deps) listTodos(w http.ResponseWriter, r *http.Request) {
	list, err := d.Goals.Todos(r.Context(), user(r).ID)
	if err != nil {
		d.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, append([]goals.Todo{}, list...)) // [] instead of null
}

func (d Deps) addTodo(w http.ResponseWriter, r *http.Request) {
	var in goals.Todo
	if err := readJSON(w, r, &in); err != nil {
		d.fail(w, r, err)
		return
	}
	d.done(w, r, d.Goals.AddTodo(r.Context(), user(r).ID, in))
}

func (d Deps) deleteTodo(w http.ResponseWriter, r *http.Request) {
	d.done(w, r, d.Goals.DeleteTodo(r.Context(), user(r).ID, pathID(r)))
}

func (d Deps) tickTodo(w http.ResponseWriter, r *http.Request) {
	d.done(w, r, d.Goals.TickTodo(r.Context(), user(r).ID, pathID(r), r.Method == http.MethodPost))
}

func (d Deps) checkIn(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Day   string
		Items []goals.CheckIn
	}
	if err := readJSON(w, r, &in); err != nil {
		d.fail(w, r, err)
		return
	}
	d.done(w, r, d.Goals.CheckIn(r.Context(), user(r).ID, in.Day, in.Items))
}

func (d Deps) review(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	review, err := d.Goals.Review(r.Context(), user(r).ID, q.Get("period"), q.Get("at"))
	if err != nil {
		d.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, review)
}

func (d Deps) undoDone(w http.ResponseWriter, r *http.Request) {
	d.done(w, r, d.Goals.UndoDone(r.Context(), user(r).ID, pathID(r), r.URL.Query().Get("day")))
}

func (d Deps) streak(w http.ResponseWriter, r *http.Request) {
	s, err := d.Goals.Streak(r.Context(), user(r).ID)
	if err != nil {
		d.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, s)
}

func (d Deps) history(w http.ResponseWriter, r *http.Request) {
	h, err := d.Goals.History(r.Context(), user(r).ID, r.URL.Query().Get("month"))
	if err != nil {
		d.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, h)
}

func (d Deps) saveSubscription(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Endpoint string
		Keys     struct{ P256dh, Auth string }
	}
	if err := readJSON(w, r, &in); err != nil {
		d.fail(w, r, err)
		return
	}
	d.done(w, r, d.Subscriptions.Save(r.Context(), user(r),
		push.Subscription{Endpoint: in.Endpoint, P256dh: in.Keys.P256dh, Auth: in.Keys.Auth}))
}

func (d Deps) pushTest(w http.ResponseWriter, r *http.Request) {
	if !d.testLimit.Allow(user(r).ID, time.Now()) {
		writeError(w, http.StatusTooManyRequests, "slow_down", "That's enough tests for now. Try again in 10 minutes.")
		return
	}
	delivered, err := d.Reminders.SendTest(r.Context(), user(r).ID, user(r).Language)
	if delivered == 0 {
		if err != nil {
			d.Logger.Warn("test notification failed", "err", err)
		}
		writeError(w, http.StatusConflict, "not_delivered", "No notification went out. Turn reminders on again on this phone.")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (d Deps) answer(w http.ResponseWriter, r *http.Request) {
	var in struct{ Answer, Timezone string }
	if err := readJSON(w, r, &in); err != nil {
		d.fail(w, r, err)
		return
	}
	next, err := d.Reminders.Answer(r.Context(), user(r).ID, user(r).Language, pathID(r), in.Answer)
	if err != nil {
		d.fail(w, r, err)
		return
	}
	// The phone tells where it is with every tap, so reminders follow a
	// traveler who never opens the app. The answer itself is already saved.
	if u := user(r); in.Timezone != u.Timezone && account.ValidTimezone(in.Timezone) {
		if err := d.Accounts.SetTimezone(r.Context(), u.ID, in.Timezone); err != nil {
			d.Logger.Warn("time zone not saved", "err", err)
		}
	}
	writeJSON(w, http.StatusOK, map[string]*push.Message{"next": next})
}

// pathID is the id in the address. Text the database cannot hold becomes "",
// which no row has, so it ends as "not found".
func pathID(r *http.Request) string {
	id := r.PathValue("id")
	if !utf8.ValidString(id) || strings.ContainsRune(id, 0) {
		return ""
	}
	return id
}

// done answers 204, or the error.
func (d Deps) done(w http.ResponseWriter, r *http.Request, err error) {
	if err != nil {
		d.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
