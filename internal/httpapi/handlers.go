package httpapi

import (
	"io"
	"net/http"
	"time"

	"github.com/tanialapalelo/dimmer/internal/account"
	"github.com/tanialapalelo/dimmer/internal/goals"
	"github.com/tanialapalelo/dimmer/internal/push"
)

func setSession(w http.ResponseWriter, token string) {
	http.SetCookie(w, &http.Cookie{
		Name: sessionCookie, Value: token, Path: "/", MaxAge: int(account.SessionLife.Seconds()),
		HttpOnly: true, Secure: true, SameSite: http.SameSiteLaxMode,
	})
}

func (d Deps) join(w http.ResponseWriter, r *http.Request) {
	var in struct{ Code, Timezone string }
	if err := readJSON(w, r, &in); err != nil {
		d.fail(w, r, err)
		return
	}
	session, restore, err := d.Accounts.Join(r.Context(), d.clientIP(r), in.Code, in.Timezone)
	if err != nil {
		d.fail(w, r, err)
		return
	}
	setSession(w, session)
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
	setSession(w, session)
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

func (d Deps) me(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]string{"timezone": user(r).Timezone, "pushKey": d.PushKey})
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
	g, err := d.Goals.Update(r.Context(), user(r).ID, r.PathValue("id"), in)
	if err != nil {
		d.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, g)
}

func (d Deps) deleteGoal(w http.ResponseWriter, r *http.Request) {
	d.done(w, r, d.Goals.Delete(r.Context(), user(r).ID, r.PathValue("id")))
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
	data, err := d.Goals.Photo(r.Context(), user(r).ID, r.PathValue("id"))
	if err != nil {
		d.fail(w, r, err)
		return
	}
	w.Header().Set("Content-Type", "image/jpeg")
	// The app adds the photo's version to the address, so a copy never goes stale.
	w.Header().Set("Cache-Control", "private, max-age=31536000, immutable")
	_, _ = w.Write(data) //nolint:gosec // G705: only checked JPEGs are stored, sent as image/jpeg with nosniff
}

func (d Deps) setPhoto(w http.ResponseWriter, r *http.Request) {
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, goals.MaxPhotoBytes))
	if err != nil {
		d.fail(w, r, err)
		return
	}
	d.done(w, r, d.Goals.SetPhoto(r.Context(), user(r).ID, r.PathValue("id"), data))
}

func (d Deps) markDone(w http.ResponseWriter, r *http.Request) {
	var in struct{ Level string }
	if err := readJSON(w, r, &in); err != nil {
		d.fail(w, r, err)
		return
	}
	d.done(w, r, d.Goals.MarkDone(r.Context(), user(r).ID, r.PathValue("id"), in.Level))
}

func (d Deps) undoDone(w http.ResponseWriter, r *http.Request) {
	d.done(w, r, d.Goals.UndoDone(r.Context(), user(r).ID, r.PathValue("id")))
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
	d.done(w, r, d.Subscriptions.Save(r.Context(), user(r).ID,
		push.Subscription{Endpoint: in.Endpoint, P256dh: in.Keys.P256dh, Auth: in.Keys.Auth}))
}

func (d Deps) pushTest(w http.ResponseWriter, r *http.Request) {
	if !d.testLimit.Allow(user(r).ID, time.Now()) {
		writeError(w, http.StatusTooManyRequests, "slow_down", "That's enough tests for now. Try again in 10 minutes.")
		return
	}
	delivered, err := d.Reminders.SendTest(r.Context(), user(r).ID)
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
	var in struct{ Answer string }
	if err := readJSON(w, r, &in); err != nil {
		d.fail(w, r, err)
		return
	}
	next, err := d.Reminders.Answer(r.Context(), user(r).ID, r.PathValue("id"), in.Answer)
	if err != nil {
		d.fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]*push.Message{"next": next})
}

// done answers 204, or the error.
func (d Deps) done(w http.ResponseWriter, r *http.Request, err error) {
	if err != nil {
		d.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
