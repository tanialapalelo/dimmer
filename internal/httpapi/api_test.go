package httpapi_test

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"image"
	"image/jpeg"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"regexp"
	"slices"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"github.com/tanialapalelo/dimmer/internal/account"
	"github.com/tanialapalelo/dimmer/internal/goals"
	"github.com/tanialapalelo/dimmer/internal/httpapi"
	"github.com/tanialapalelo/dimmer/internal/planner"
	"github.com/tanialapalelo/dimmer/internal/push"
	"github.com/tanialapalelo/dimmer/internal/reminder"
	"github.com/tanialapalelo/dimmer/internal/testdb"
)

type noPush struct{}

func (noPush) Send(context.Context, push.Subscription, push.Message) error { return nil }

type fakePlanner struct{}

func (fakePlanner) Plan(_ context.Context, in planner.Request) (planner.Plan, error) {
	if in.Title == "fail" {
		return planner.Plan{}, planner.ErrFailed
	}
	return planner.Plan{StepLow: "Low: " + in.Title}, nil
}

func newServer(t *testing.T) *httptest.Server {
	t.Helper()
	return newServerWith(t, fakePlanner{})
}

func newServerWith(t *testing.T, plans httpapi.Planner) *httptest.Server {
	t.Helper()
	pool := testdb.New(t)
	g := goals.New(pool, time.Now)
	srv := httptest.NewServer(httpapi.New(httpapi.Deps{
		DB: pool, Accounts: account.New(pool, 500, time.Now), Goals: g, Subscriptions: push.NewStore(pool),
		Reminders: reminder.New(pool, g, noPush{}, time.Now), PushKey: "public-key", Planner: plans, Quota: planner.NewQuota(pool, time.Now),
		Static: fstest.MapFS{"index.html": {Data: []byte("<title>Dimmer</title>")}},
		Logger: slog.New(slog.NewTextHandler(io.Discard, nil)),
	}))
	t.Cleanup(srv.Close)
	return srv
}

type client struct {
	t       *testing.T
	base    string
	cookie  *http.Cookie
	headers map[string]string
}

func (c *client) do(method, path string, body any) (*http.Response, []byte) {
	c.t.Helper()
	var r io.Reader
	switch b := body.(type) {
	case nil:
	case []byte:
		r = bytes.NewReader(b)
	case string:
		r = strings.NewReader(b)
	default:
		data, err := json.Marshal(b)
		if err != nil {
			c.t.Fatal(err)
		}
		r = bytes.NewReader(data)
	}
	req, err := http.NewRequest(method, c.base+path, r)
	if err != nil {
		c.t.Fatal(err)
	}
	if c.cookie != nil {
		req.AddCookie(c.cookie)
	}
	for k, v := range c.headers {
		req.Header.Set(k, v)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		c.t.Fatal(err)
	}
	defer func() { _ = resp.Body.Close() }()
	data, _ := io.ReadAll(resp.Body)
	return resp, data
}

func (c *client) want(status int, method, path string, body any) []byte {
	c.t.Helper()
	resp, data := c.do(method, path, body)
	if resp.StatusCode != status {
		c.t.Fatalf("%s %s: got %d %s, want %d", method, path, resp.StatusCode, data, status)
	}
	return data
}

func join(t *testing.T, srv *httptest.Server) (*client, string) {
	t.Helper()
	c := &client{t: t, base: srv.URL}
	resp, data := c.do("POST", "/api/join", map[string]string{"timezone": "Asia/Jakarta"})
	if resp.StatusCode != http.StatusOK || len(resp.Cookies()) != 1 {
		t.Fatalf("join: %d %s", resp.StatusCode, data)
	}
	c.cookie = resp.Cookies()[0]
	var out struct{ Restore string }
	if err := json.Unmarshal(data, &out); err != nil {
		t.Fatal(err)
	}
	return c, out.Restore
}

var goal = map[string]any{"title": "Run", "why": "Health", "stepLow": "Walk", "stepMedium": "3 km", "stepFull": "6 km", "perWeek": 2}

func addGoal(c *client) string {
	c.t.Helper()
	var g goals.Goal
	if err := json.Unmarshal(c.want(201, "POST", "/api/goals", goal), &g); err != nil {
		c.t.Fatal(err)
	}
	return g.ID
}

func TestSessionCookieIsLockedDown(t *testing.T) {
	c, _ := join(t, newServer(t))
	k := c.cookie
	if !k.HttpOnly || !k.Secure || k.SameSite != http.SameSiteLaxMode || k.Name != "__Host-session" || k.MaxAge < 86400*365 {
		t.Fatalf("cookie %+v", k)
	}
}

func TestEveryRouteNeedsASession(t *testing.T) {
	c := &client{t: t, base: newServer(t).URL}
	for _, route := range []string{
		"GET /api/me", "PUT /api/timezone", "POST /api/restore-link", "POST /api/sign-out-others", "GET /api/goals", "POST /api/goals", "PUT /api/goals/order",
		"PUT /api/goals/x", "DELETE /api/goals/x", "GET /api/goals/x/photo", "PUT /api/goals/x/photo", "POST /api/goals/x/done", "DELETE /api/goals/x/done", "GET /api/steps", "GET /api/streak", "GET /api/board", "PUT /api/board", "GET /api/board/photos/x", "PUT /api/board/photos/x", "DELETE /api/board/photos/x",
		"POST /api/goals/x/not-today", "POST /api/goals/x/move", "POST /api/goals/x/amounts", "PUT /api/pieces/x/date", "POST /api/goals/x/reached", "DELETE /api/goals/x/reached", "PUT /api/pace", "PUT /api/break", "DELETE /api/break", "PUT /api/goals/x/note", "POST /api/calendar-link", "DELETE /api/calendar-link", "PUT /api/goals/x/pieces", "POST /api/pieces/x/done", "DELETE /api/pieces/x/done", "POST /api/checkins", "POST /api/plan", "GET /api/todos", "POST /api/todos", "DELETE /api/todos/x", "POST /api/todos/x/done", "DELETE /api/todos/x/done", "GET /api/review", "PUT /api/preferences",
		"POST /api/push-subscriptions", "POST /api/push-test", "POST /api/reminders/x/answer", "GET /api/anything-new",
	} {
		method, path, _ := strings.Cut(route, " ")
		c.want(401, method, path, nil)
	}
	c.want(200, "GET", "/api/health", nil)
	c.want(200, "GET", "/", nil)
}

func TestOtherSitesCannotAct(t *testing.T) {
	c, _ := join(t, newServer(t))
	c.headers = map[string]string{"Sec-Fetch-Site": "cross-site", "Origin": "https://evil.example"}
	c.want(403, "POST", "/api/goals", goal)
	c.headers = map[string]string{"Sec-Fetch-Site": "same-origin"}
	c.want(201, "POST", "/api/goals", goal)
}

func TestSecurityHeaders(t *testing.T) {
	c := &client{t: t, base: newServer(t).URL}
	resp, _ := c.do("GET", "/", nil)
	csp := resp.Header.Get("Content-Security-Policy")
	for _, part := range []string{"default-src 'self'", "frame-ancestors 'none'", "object-src 'none'", "base-uri 'none'"} {
		if !strings.Contains(csp, part) {
			t.Errorf("CSP %q lacks %s", csp, part)
		}
	}
	if strings.Contains(csp, "unsafe") {
		t.Errorf("CSP allows unsafe code: %s", csp)
	}
	if resp.Header.Get("X-Content-Type-Options") != "nosniff" || resp.Header.Get("Referrer-Policy") != "no-referrer" {
		t.Errorf("headers %v", resp.Header)
	}
}

func TestGoalJourney(t *testing.T) {
	srv := newServer(t)
	c, _ := join(t, srv)
	stranger, _ := join(t, srv)
	id := addGoal(c)

	var photo bytes.Buffer
	if err := jpeg.Encode(&photo, image.NewGray(image.Rect(0, 0, 8, 8)), nil); err != nil {
		t.Fatal(err)
	}
	c.want(204, "PUT", "/api/goals/"+id+"/photo", photo.Bytes())
	resp, data := c.do("GET", "/api/goals/"+id+"/photo", nil)
	if !bytes.Equal(data, photo.Bytes()) || resp.Header.Get("Content-Type") != "image/jpeg" || !strings.HasPrefix(resp.Header.Get("Cache-Control"), "private") {
		t.Fatalf("photo: %v", resp.Header)
	}
	c.want(415, "PUT", "/api/goals/"+id+"/photo", "not a photo")
	c.want(413, "PUT", "/api/goals/"+id+"/photo", make([]byte, goals.MaxPhotoBytes+1))
	stranger.want(404, "GET", "/api/goals/"+id+"/photo", nil)

	own := "/api/board/photos/" + id // any UUID will do
	c.want(204, "PUT", own, photo.Bytes())
	c.want(200, "GET", own, nil)
	stranger.want(404, "GET", own, nil)
	stranger.want(404, "DELETE", own, nil)
	c.want(415, "PUT", own, "not a photo")
	full := make([]goals.Pin, 120) // more than 20 goals, 30 photos and every sentence need
	for i := range full {
		full[i] = goals.Pin{ID: fmt.Sprintf("photo-00000000-0000-4000-8000-%012d", i), Height: 1.35, Photo: "peony", Text: strings.Repeat("あ", 60)}
	}
	c.want(204, "PUT", "/api/board", map[string]any{"pins": full})
	c.want(204, "PUT", "/api/board", map[string]any{"pins": []any{map[string]any{"id": "own-" + id, "height": 1.2}}})
	c.want(400, "PUT", "/api/board", map[string]any{"pins": []any{map[string]any{"id": "<script>", "height": 1.2}}})
	if got := string(c.want(200, "GET", "/api/board", nil)); !strings.Contains(got, `"pins":[{"id":"own-`+id) || !strings.Contains(got, `"photos":["`+id) {
		t.Fatalf("board: %s", got)
	}
	c.want(204, "DELETE", own, nil)
	stranger.want(404, "DELETE", "/api/goals/"+id, nil)
	stranger.want(400, "POST", "/api/goals", map[string]any{"key": id, "title": "Mine", "stepLow": "a", "stepMedium": "b", "stepFull": "c", "perWeek": 3})
	// A character the database can't hold is a bad request, and no error of ours.
	c.want(400, "POST", "/api/goals/"+id+"/done", map[string]string{"level": "low", "pieceId": "\x00"})
	c.want(400, "POST", "/api/todos", map[string]any{"id": id, "title": "x", "goalId": "\x00"})
	c.want(400, "POST", "/api/checkins", map[string]any{"items": []any{map[string]any{"goalId": "\x00", "value": 1}}})

	c.want(204, "POST", "/api/goals/"+id+"/done", map[string]string{"level": "low"})
	c.want(400, "POST", "/api/goals/"+id+"/done", map[string]string{"level": "huge"})
	var list []goals.Goal
	if err := json.Unmarshal(c.want(200, "GET", "/api/goals", nil), &list); err != nil || len(list) != 1 || list[0].Steps != 1 || !list[0].DoneToday || list[0].PhotoVersion == 0 {
		t.Fatalf("list %+v, err %v", list, err)
	}
	var month goals.History
	if err := json.Unmarshal(c.want(200, "GET", "/api/steps?month="+time.Now().UTC().Add(7*time.Hour).Format("2006-01"), nil), &month); err != nil || len(month.Steps) != 1 || month.Steps[0].GoalID != id {
		t.Fatalf("history %+v, err %v", month, err)
	}
	var streak goals.Streak
	if err := json.Unmarshal(c.want(200, "GET", "/api/streak", nil), &streak); err != nil || streak.Past == nil {
		t.Fatalf("streak %+v, err %v", streak, err)
	}
	c.want(400, "GET", "/api/steps?month=soon", nil)
	c.want(400, "GET", "/api/steps", nil)
	c.want(204, "DELETE", "/api/goals/"+id+"/done", nil)
	c.want(200, "PUT", "/api/goals/"+id, goal)
	c.want(204, "PUT", "/api/goals/order", map[string]any{"ids": []string{id}})
	c.want(400, "PUT", "/api/goals/order", map[string]any{"ids": []string{}})
	c.want(204, "DELETE", "/api/goals/"+id, nil)
}

func TestPlan(t *testing.T) {
	srv := newServer(t)
	c, _ := join(t, srv)
	if got := string(c.want(200, "POST", "/api/plan", map[string]any{"title": "Run", "perWeek": 3})); !strings.Contains(got, "Low: Run") {
		t.Fatalf("got %s", got)
	}
	c.want(502, "POST", "/api/plan", map[string]any{"title": "fail", "perWeek": 3})
	for range 20 { // a mistake costs nothing
		c.want(400, "POST", "/api/plan", map[string]any{"title": " ", "perWeek": 3})
	}
	for range 3 {
		c.want(200, "POST", "/api/plan", map[string]any{"title": "Run", "perWeek": 3})
	}
	c.want(429, "POST", "/api/plan", map[string]any{"title": "Run", "perWeek": 3})

	// One address with many new boards must not use up what is there for all.
	allowed := 5
	for range 6 {
		more, _ := join(t, srv)
		for range 5 {
			if resp, _ := more.do("POST", "/api/plan", map[string]any{"title": "Run", "perWeek": 3}); resp.StatusCode == 200 {
				allowed++
			}
		}
	}
	if allowed > 15 {
		t.Fatalf("%d plans in a day from one address, want at most 15", allowed)
	}

	without, _ := join(t, newServerWith(t, nil))
	without.want(404, "POST", "/api/plan", map[string]any{"title": "Run", "perWeek": 3})
	if got := string(without.want(200, "GET", "/api/me", nil)); !strings.Contains(got, `"ai":false`) {
		t.Fatalf("got %s", got)
	}
}

func TestTodoJourney(t *testing.T) {
	srv := newServer(t)
	c, _ := join(t, srv)
	stranger, _ := join(t, srv)
	const id = "22222222-2222-4222-8222-222222222222"
	if got := string(c.want(200, "GET", "/api/todos", nil)); strings.TrimSpace(got) != "[]" {
		t.Fatalf("got %s", got)
	}
	c.want(400, "POST", "/api/todos", map[string]any{"id": id, "title": ""})
	c.want(204, "POST", "/api/todos", map[string]any{"id": id, "title": "Buy shoes", "goalId": addGoal(c)})
	stranger.want(404, "POST", "/api/todos/"+id+"/done", nil)
	c.want(204, "POST", "/api/todos/"+id+"/done", nil)
	var list []goals.Todo
	if err := json.Unmarshal(c.want(200, "GET", "/api/todos", nil), &list); err != nil || len(list) != 1 || !list[0].Done {
		t.Fatalf("got %+v, err %v", list, err)
	}
	c.want(204, "DELETE", "/api/todos/"+id+"/done", nil)
	c.want(204, "DELETE", "/api/todos/"+id, nil)
	c.want(404, "DELETE", "/api/todos/"+id, nil)
}

func TestInvalidGoalNamesTheField(t *testing.T) {
	c, _ := join(t, newServer(t))
	bad := map[string]any{}
	for k, v := range goal {
		bad[k] = v
	}
	bad["stepLow"] = ""
	if data := c.want(400, "POST", "/api/goals", bad); !strings.Contains(string(data), `"field":"stepLow"`) {
		t.Fatalf("got %s", data)
	}
	c.want(400, "POST", "/api/goals", "{not json")
	c.want(413, "POST", "/api/goals", `{"title":"`+strings.Repeat("a", 65<<10)+`"}`)
}

func TestRestoreOnAnotherPhone(t *testing.T) {
	srv := newServer(t)
	c, first := join(t, srv)
	id := addGoal(c)
	var link struct{ Restore string }
	if err := json.Unmarshal(c.want(200, "POST", "/api/restore-link", nil), &link); err != nil || link.Restore == "" {
		t.Fatal("no restore link")
	}
	phone := &client{t: t, base: srv.URL}
	phone.want(401, "POST", "/api/restore", map[string]string{"restore": first})
	resp, _ := phone.do("POST", "/api/restore", map[string]string{"restore": link.Restore})
	if resp.StatusCode != 204 {
		t.Fatalf("restore: %d", resp.StatusCode)
	}
	phone.cookie = resp.Cookies()[0]
	if data := phone.want(200, "GET", "/api/goals", nil); !strings.Contains(string(data), id) {
		t.Fatalf("goals on the new phone: %s", data)
	}
}

func TestPushRoutes(t *testing.T) {
	c, _ := join(t, newServer(t))
	if data := c.want(200, "GET", "/api/me", nil); !strings.Contains(string(data), "public-key") {
		t.Fatalf("me: %s", data)
	}
	c.want(400, "POST", "/api/push-subscriptions", map[string]any{"endpoint": "http://127.0.0.1", "keys": map[string]string{"p256dh": "a", "auth": "b"}})
	c.want(409, "POST", "/api/push-test", nil) // nothing to send to yet
	if data := c.want(200, "POST", "/api/reminders/test/answer", map[string]string{"answer": "low"}); !strings.Contains(string(data), "Low energy works") {
		t.Fatalf("test answer: %s", data)
	}
	c.want(404, "POST", "/api/reminders/nope/answer", map[string]string{"answer": "done"})
	c.want(400, "POST", "/api/reminders/00000000-0000-0000-0000-000000000000/answer", map[string]string{"answer": "maybe"})
	c.want(400, "PUT", "/api/timezone", map[string]string{"timezone": "Mars/Base"})
	c.want(204, "PUT", "/api/timezone", map[string]string{"timezone": "Asia/Tokyo"})
	for range 3 {
		c.do("POST", "/api/push-test", nil)
	}
	c.want(429, "POST", "/api/push-test", nil)
}

func TestEnteringIsLimited(t *testing.T) {
	c := &client{t: t, base: newServer(t).URL}
	for range 20 {
		c.want(200, "POST", "/api/join", map[string]string{"timezone": "UTC"})
	}
	c.want(429, "POST", "/api/join", map[string]string{"timezone": "UTC"})
	for range 10 {
		c.want(401, "POST", "/api/restore", map[string]string{"restore": "guess"})
	}
	c.want(429, "POST", "/api/restore", map[string]string{"restore": "guess"})
}

func TestAnotherSiteCannotMakeABoardHere(t *testing.T) {
	c := &client{t: t, base: newServer(t).URL, headers: map[string]string{"Sec-Fetch-Site": "cross-site"}}
	c.want(403, "POST", "/api/join", map[string]string{"timezone": "UTC"})
}

func TestBadIDsAreNotFound(t *testing.T) {
	c, _ := join(t, newServer(t))
	for _, route := range []string{"DELETE /api/goals/%00", "GET /api/goals/x/photo", "GET /api/board/photos/x", "DELETE /api/board/photos/%00", "DELETE /api/goals/x/done", "POST /api/goals/x/not-today", "POST /api/goals/%00/reached", "POST /api/pieces/%00/done", "PUT /api/goals/x/pieces", "PUT /api/goals/x/note", "PUT /api/goals/%00/note", "GET /api/calendar/x", "GET /api/calendar/%00.ics", "GET /api/calendar/.ics", "POST /api/reminders/%00/answer"} {
		method, path, _ := strings.Cut(route, " ")
		c.want(404, method, path, map[string]string{"answer": "done", "note": "x"})
	}
}

func TestAnswerCarriesTheTimezone(t *testing.T) {
	c, _ := join(t, newServer(t))
	c.want(200, "POST", "/api/reminders/test/answer", map[string]string{"answer": "done", "timezone": "Asia/Tokyo"})
	if data := c.want(200, "GET", "/api/me", nil); !strings.Contains(string(data), "Asia/Tokyo") {
		t.Fatalf("me: %s", data)
	}
	c.want(200, "POST", "/api/reminders/test/answer", map[string]string{"answer": "done", "timezone": "Mars/Base"})
}

func TestSignOutOtherPhones(t *testing.T) {
	srv := newServer(t)
	c, link := join(t, srv)
	lost := &client{t: t, base: srv.URL}
	resp, _ := lost.do("POST", "/api/restore", map[string]string{"restore": link})
	lost.cookie = resp.Cookies()[0]
	lost.want(200, "GET", "/api/goals", nil)
	if data := c.want(200, "POST", "/api/sign-out-others", nil); !strings.Contains(string(data), "restore") {
		t.Fatalf("got %s", data)
	}
	lost.want(401, "GET", "/api/goals", nil)
	c.want(200, "GET", "/api/goals", nil)
}

func TestBreakdownAndReview(t *testing.T) {
	c, _ := join(t, newServer(t))
	id := addGoal(c)
	c.want(200, "PUT", "/api/goals/"+id, map[string]any{"kind": "project", "title": "Run", "perWeek": 2})
	c.want(204, "PUT", "/api/goals/"+id+"/pieces", map[string]any{"pieces": []map[string]any{{"title": "Learn", "heading": true}, {"title": "One"}, {"title": "Two", "due": "2027-03-14", "own": true}, {"title": "Race"}}})
	// An app that is still open from before steps were one list must not lose them.
	c.want(400, "PUT", "/api/goals/"+id+"/pieces", map[string]any{"pieces": []map[string]any{{"title": "Learn", "pieces": []string{"One"}}}})
	c.want(400, "PUT", "/api/goals/"+id+"/pieces", map[string]any{"pieces": []map[string]any{{"title": " "}}})
	var list []goals.Goal
	if err := json.Unmarshal(c.want(200, "GET", "/api/goals", nil), &list); err != nil || list[0].Next == nil || list[0].Next.Title != "One" {
		t.Fatalf("list %+v, err %v", list, err)
	}
	c.want(204, "POST", "/api/goals/"+id+"/done", map[string]string{"level": "medium", "pieceId": list[0].Next.ID})
	c.want(204, "DELETE", "/api/pieces/"+list[0].Next.ID+"/done", nil)
	c.want(204, "POST", "/api/pieces/"+list[0].Next.ID+"/done", nil)
	c.want(404, "POST", "/api/pieces/"+list[0].Pieces[0].ID+"/done", nil) // a heading
	c.want(204, "POST", "/api/goals/"+id+"/not-today", nil)
	c.want(204, "POST", "/api/checkins", map[string]any{"items": []map[string]any{{"goalId": id, "feeling": 1}}})
	c.want(400, "POST", "/api/checkins", map[string]any{"items": []map[string]any{{"goalId": id, "value": 3}}})
	c.want(404, "POST", "/api/checkins", map[string]any{"items": []map[string]any{{"goalId": "x", "value": 3}}})
	var r goals.Review
	if err := json.Unmarshal(c.want(200, "GET", "/api/review?period=month", nil), &r); err != nil || len(r.Goals) != 1 || r.Goals[0].Verdict != "closer" || r.Goals[0].Done != 1 {
		t.Fatalf("review %+v, err %v", r, err)
	}
	c.want(400, "GET", "/api/review?period=decade", nil)
	c.want(400, "GET", "/api/review?period=week&at=2999-01-01", nil)
}

func TestYesterdayBreakAndReached(t *testing.T) {
	c, _ := join(t, newServer(t))
	id := addGoal(c)
	jakarta, err := time.LoadLocation("Asia/Jakarta") // where the person who joined is
	if err != nil {
		t.Fatal(err)
	}
	today := time.Now().In(jakarta)
	day := func(add int) string { return today.AddDate(0, 0, add).Format(time.DateOnly) }
	c.want(204, "POST", "/api/goals/"+id+"/done", map[string]string{"level": "low", "day": day(-1)})
	c.want(204, "DELETE", "/api/goals/"+id+"/done?day="+day(-1), nil)
	c.want(400, "POST", "/api/goals/"+id+"/done", map[string]string{"level": "low", "day": day(-9)})
	c.want(400, "DELETE", "/api/goals/"+id+"/done?day=x", nil)
	c.want(204, "POST", "/api/checkins", map[string]any{"day": day(-1), "items": []map[string]any{{"goalId": id, "feeling": 1}}})
	c.want(400, "POST", "/api/checkins", map[string]any{"day": day(-9), "items": []map[string]any{{"goalId": id, "feeling": 1}}})

	c.want(400, "PUT", "/api/break", map[string]string{"until": day(400)})
	c.want(204, "PUT", "/api/break", map[string]string{"until": day(7)})
	if data := c.want(200, "GET", "/api/me", nil); !strings.Contains(string(data), `"breakUntil":"`+day(7)+`"`) {
		t.Fatalf("me: %s", data)
	}
	c.want(204, "DELETE", "/api/break", nil)
	if data := c.want(200, "GET", "/api/me", nil); !strings.Contains(string(data), `"breakUntil":""`) {
		t.Fatalf("me: %s", data)
	}

	c.want(204, "POST", "/api/goals/"+id+"/reached", nil)
	if data := c.want(200, "GET", "/api/goals", nil); !strings.Contains(string(data), `"reached":"`+day(0)+`"`) {
		t.Fatalf("goals: %s", data)
	}
	c.want(204, "DELETE", "/api/goals/"+id+"/reached", nil)
}

func TestCalendarLink(t *testing.T) {
	srv := newServer(t)
	c, _ := join(t, srv)
	other, _ := join(t, srv)
	other.want(201, "POST", "/api/goals", map[string]any{"title": "Somebody else", "stepLow": "a", "stepMedium": "b", "stepFull": "c", "perWeek": 7})
	c.want(201, "POST", "/api/goals", map[string]any{"title": "Run", "stepLow": "Walk", "stepMedium": "3 km", "stepFull": "6 km", "perWeek": 7})
	link := func() string {
		var out struct{ Calendar string }
		if err := json.Unmarshal(c.want(200, "POST", "/api/calendar-link", nil), &out); err != nil || len(out.Calendar) < 43 {
			t.Fatalf("link %q, err %v", out.Calendar, err)
		}
		return "/api/calendar/" + out.Calendar + ".ics"
	}
	app := &client{t: t, base: srv.URL} // a calendar app has no cookie
	first := link()
	resp, data := app.do("GET", first, nil)
	if resp.StatusCode != 200 || resp.Header.Get("Content-Type") != "text/calendar; charset=utf-8" || resp.Header.Get("Cache-Control") != "no-store" {
		t.Fatalf("got %d %v", resp.StatusCode, resp.Header)
	}
	if s := string(data); !strings.Contains(s, "SUMMARY:Run") || strings.Contains(s, "Somebody else") {
		t.Fatalf("calendar: %s", s)
	}
	if data := c.want(200, "GET", "/api/me", nil); !strings.Contains(string(data), `"calendar":true`) {
		t.Fatalf("me: %s", data)
	}
	// The address of a calendar opens nothing else.
	token := strings.TrimSuffix(strings.TrimPrefix(first, "/api/calendar/"), ".ics")
	app.want(401, "POST", "/api/restore", map[string]string{"restore": token})
	thief := &client{t: t, base: srv.URL, cookie: &http.Cookie{Name: "__Host-session", Value: token}}
	thief.want(401, "GET", "/api/goals", nil)

	second := link()
	app.want(404, "GET", first, nil)
	app.want(200, "GET", second, nil)
	c.want(204, "DELETE", "/api/calendar-link", nil)
	app.want(404, "GET", second, nil)

	third := link()
	c.want(200, "POST", "/api/sign-out-others", nil)
	app.want(404, "GET", third, nil)

	fourth := link()
	for range 58 { // two were used above
		app.want(200, "GET", fourth, nil)
	}
	app.want(429, "GET", fourth, nil)
}

func TestNotes(t *testing.T) {
	srv := newServer(t)
	c, _ := join(t, srv)
	other, _ := join(t, srv)
	id := addGoal(c)
	path := "/api/goals/" + id + "/note"
	c.want(204, "PUT", path, map[string]string{"note": " It rained, and I went. "})
	if data := c.want(200, "GET", "/api/goals", nil); !strings.Contains(string(data), `"note":"It rained, and I went."`) {
		t.Fatalf("goals: %s", data)
	}
	if data := c.want(200, "GET", "/api/review?period=year", nil); !strings.Contains(string(data), `"note":"It rained, and I went."`) {
		t.Fatalf("review: %s", data)
	}
	other.want(404, "PUT", path, map[string]string{"note": "mine now"})
	other.want(204, "PUT", path, map[string]string{"note": ""}) // takes nothing away
	if data := other.want(200, "GET", "/api/review?period=year", nil); !strings.Contains(string(data), `"notes":[]`) {
		t.Fatalf("someone else's review: %s", data)
	}
	c.want(400, "PUT", path, map[string]string{"note": strings.Repeat("a", 241)})
	c.want(400, "PUT", path, map[string]string{"note": "a\nb"})
	c.want(400, "PUT", path, map[string]string{"note": "a", "day": "2020-01-01"})
	if data := c.want(200, "GET", "/api/goals", nil); !strings.Contains(string(data), `"note":"It rained, and I went."`) {
		t.Fatalf("goals: %s", data)
	}
	c.want(204, "PUT", path, map[string]string{"note": ""})
	if data := c.want(200, "GET", "/api/goals", nil); !strings.Contains(string(data), `"note":""`) {
		t.Fatalf("goals: %s", data)
	}
}

func TestPreferences(t *testing.T) {
	c, _ := join(t, newServer(t))
	if data := c.want(200, "GET", "/api/me", nil); !strings.Contains(string(data), `"remindAt":"19:30"`) || !strings.Contains(string(data), "Small steps count.") {
		t.Fatalf("me: %s", data)
	}
	c.want(204, "PUT", "/api/preferences", map[string]any{"remindAt": "07:00", "boardLines": []string{" Calm. ", ""}})
	if data := c.want(200, "GET", "/api/me", nil); !strings.Contains(string(data), `"remindAt":"07:00"`) || !strings.Contains(string(data), `"boardLines":["Calm."]`) {
		t.Fatalf("me: %s", data)
	}
	c.want(400, "PUT", "/api/preferences", map[string]any{"remindAt": "7:00"})
	c.want(400, "PUT", "/api/preferences", map[string]any{"remindAt": "07:00", "boardLines": slices.Repeat([]string{"a"}, 13)})
	c.want(400, "PUT", "/api/preferences", map[string]any{"remindAt": "07:00", "boardLines": []string{strings.Repeat("a", 61)}})
}

func TestTakingDataAlongAndLeaving(t *testing.T) {
	srv := newServer(t)
	c, link := join(t, srv)
	other, _ := join(t, srv)
	addGoal(other)
	id := addGoal(c)
	var photo bytes.Buffer
	if err := jpeg.Encode(&photo, image.NewGray(image.Rect(0, 0, 4, 4)), nil); err != nil {
		t.Fatal(err)
	}
	c.want(204, "PUT", "/api/goals/"+id+"/photo", photo.Bytes())
	c.want(204, "PUT", "/api/board/photos/"+id, photo.Bytes())
	c.want(204, "POST", "/api/goals/"+id+"/done", map[string]string{"level": "low"})
	c.want(204, "PUT", "/api/goals/"+id+"/note", map[string]string{"note": "It rained."})
	c.want(200, "POST", "/api/calendar-link", nil)

	data := c.want(200, "GET", "/api/export", nil)
	z, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		t.Fatal(err)
	}
	if len(z.File) != 3 || z.File[2].Name != "photos/board-"+id+".jpg" || z.File[0].Name != "dimmer.json" || z.File[1].Name != "photos/"+id+".jpg" {
		t.Fatalf("files: %v", z.File)
	}
	f, err := z.File[0].Open()
	if err != nil {
		t.Fatal(err)
	}
	var saved struct {
		Account map[string]any
		Goals   []map[string]any
		Steps   []map[string]any `json:"finished_steps"`
		Notes   []map[string]any
	}
	if err := json.NewDecoder(f).Decode(&saved); err != nil {
		t.Fatal(err)
	}
	if len(saved.Goals) != 1 || saved.Goals[0]["title"] != "Run" || len(saved.Steps) != 1 || saved.Account["restore_hash"] != nil || saved.Account["calendar_hash"] != nil || saved.Account["has_calendar_link"] != true || len(saved.Notes) != 1 {
		t.Fatalf("saved: %+v", saved)
	}

	resp, _ := c.do("DELETE", "/api/me", nil)
	if resp.StatusCode != 204 || len(resp.Cookies()) != 1 || resp.Cookies()[0].MaxAge >= 0 || resp.Header.Get("Clear-Site-Data") == "" {
		t.Fatalf("delete: %d %v", resp.StatusCode, resp.Header)
	}
	c.want(401, "GET", "/api/goals", nil)
	(&client{t: t, base: srv.URL}).want(401, "POST", "/api/restore", map[string]string{"restore": link})
	if got := string(other.want(200, "GET", "/api/goals", nil)); !strings.Contains(got, "Run") {
		t.Fatalf("someone else's goals: %s", got)
	}
	other.want(204, "POST", "/api/sign-out", nil)
	other.want(401, "GET", "/api/me", nil)
}

func TestLanguage(t *testing.T) {
	c, _ := join(t, newServer(t))
	c.want(400, "PUT", "/api/language", map[string]string{"language": "xx"})
	c.want(204, "PUT", "/api/language", map[string]string{"language": "id"})
	if got := string(c.want(200, "GET", "/api/me", nil)); !strings.Contains(got, `"language":"id"`) {
		t.Fatalf("me: %s", got)
	}
	if got := string(c.want(200, "POST", "/api/reminders/test/answer", map[string]string{"answer": "done"})); !strings.Contains(got, "Selesai berfungsi") {
		t.Fatalf("answer: %s", got)
	}
}

func TestAScriptIsSlowedDown(t *testing.T) {
	srv := newServer(t)
	c, _ := join(t, srv)
	for range 120 {
		c.want(204, "PUT", "/api/language", map[string]string{"language": "en"})
	}
	c.want(429, "PUT", "/api/language", map[string]string{"language": "en"})
	c.want(200, "GET", "/api/goals", nil) // looking still works
	other, _ := join(t, srv)
	other.want(204, "PUT", "/api/language", map[string]string{"language": "en"})
}

func TestCookiesWithoutHTTPSOnlyOnOnesOwnComputer(t *testing.T) {
	pool := testdb.New(t)
	for _, local := range []bool{false, true} {
		h := httpapi.New(httpapi.Deps{DB: pool, Accounts: account.New(pool, 500, time.Now), Goals: goals.New(pool, time.Now), Local: local})
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/api/join", strings.NewReader(`{"timezone":"UTC"}`)))
		plain := ""
		for _, c := range w.Result().Cookies() {
			if !c.HttpOnly || c.SameSite != http.SameSiteLaxMode {
				t.Errorf("a script or another site can use %q", c.Name)
			}
			if !c.Secure {
				plain = c.Value
			}
		}
		if (plain != "") != local {
			t.Fatalf("local %v: cookie without https %q", local, plain)
		}
		if !local {
			continue
		}
		r := httptest.NewRequest(http.MethodGet, "/api/me", nil)
		r.AddCookie(&http.Cookie{Name: "session", Value: plain})
		w = httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != http.StatusOK {
			t.Fatalf("Safari on this computer: %d", w.Code)
		}
	}
}

// The app counts what is in a list, so a missing one would break the screen.
func TestListsAreNeverNull(t *testing.T) {
	srv := newServer(t)
	c, _ := join(t, srv)
	for _, kind := range []string{"habit", "project", "number"} {
		in := map[string]any{"kind": kind, "title": kind, "perWeek": 2, "stepLow": "a", "stepMedium": "b", "stepFull": "c"}
		if kind == "number" {
			in["start"], in["target"] = 0, 10
		}
		c.want(201, "POST", "/api/goals", in)
	}
	list := regexp.MustCompile(`"(days|usual|pieces|week|goals|notes|steps|past|photos|boardLines)":null`)
	for _, path := range []string{"/api/goals", "/api/me", "/api/todos", "/api/board", "/api/streak", "/api/steps?month=2027-01", "/api/review?period=week"} {
		if got := c.want(200, "GET", path, nil); list.Match(got) || string(got) == "null" {
			t.Errorf("%s: %s", path, got)
		}
	}
}
