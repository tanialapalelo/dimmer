package httpapi

import (
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func get(t *testing.T, path string) *httptest.ResponseRecorder {
	t.Helper()
	dir := t.TempDir() // real files: the ones in the server refuse more names than fstest does
	if err := os.Mkdir(filepath.Join(dir, "assets"), 0o700); err != nil {
		t.Fatal(err)
	}
	for name, text := range map[string]string{
		"index.html":  `<html lang="%LANG%"><title>%TITLE%</title><!--LANGUAGES--><link rel="canonical" href="%URL%"><meta name="robots" content="%ROBOTS%"><meta content="%SITE%/og.jpg"><meta name="ai" content="%AI%"><meta name="count" content="%COUNT%">`,
		"assets/a.js": "app", "sw.js": "worker",
	} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(text), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	h := spaHandler(os.DirFS(dir), "https://dimmer.example/", "mailto:hi@dimmer.example", "an-id", true)
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
	return w
}

// A missing script must not come back as the page: a browser would keep it.
// An address the app doesn't have says so, or search engines keep that too.
func TestStatusOfEveryKindOfAddress(t *testing.T) {
	for path, want := range map[string]int{"/": 200, "/index.html": 200, "/restore": 200, "/privacy": 200, "/privacy/": 200, "/id": 200, "/.well-known/security.txt": 200, "/sw.js": 200, "/assets/a.js": 200,
		"/assets/old.js": 404, "/assets/": 404, "/assets": 404, "/wp-login.php": 404, "/a/../../b": 404} {
		w := get(t, path)
		if w.Code == 307 || w.Code == 301 { // cleaned first
			w = get(t, w.Header().Get("Location"))
		}
		if w.Code != want {
			t.Errorf("%s: got %d, want %d", path, w.Code, want)
		}
		if strings.Contains(w.Body.String(), "%") || strings.Contains(w.Body.String(), "a.js</a>") {
			t.Errorf("%s: %s", path, w.Body)
		}
	}
}

func TestPagesTellSearchEnginesWhatTheyAre(t *testing.T) {
	front := get(t, "/").Body.String()
	for _, want := range []string{"vision board app, one small step a day</title>", `href="https://dimmer.example/"`, `content="index, follow`, `https://dimmer.example/og.jpg`, `name="ai" content="on"`, `name="count" content="an-id"`} {
		if !strings.Contains(front, want) {
			t.Errorf("front page misses %s: %s", want, front)
		}
	}
	if got := get(t, "/privacy").Body.String(); !strings.Contains(got, "<title>Privacy | Dimmer</title>") || !strings.Contains(got, `href="https://dimmer.example/privacy"`) {
		t.Errorf("privacy: %s", got)
	}
	indonesian := get(t, "/id").Body.String()
	for _, want := range []string{`<html lang="id">`, "satu langkah kecil tiap hari</title>", `rel="canonical" href="https://dimmer.example/id"`, `content="index, follow`} {
		if !strings.Contains(indonesian, want) {
			t.Errorf("the Indonesian front page misses %s: %s", want, indonesian)
		}
	}
	for path, want := range map[string]int{"/": 3, "/id": 3, "/privacy": 0, "/nothing-here": 0} { // each of the two names both
		if got := strings.Count(get(t, path).Body.String(), "hreflang="); got != want {
			t.Errorf("%s names %d languages, want %d", path, got, want)
		}
	}
	for _, path := range []string{"/restore", "/nothing-here"} {
		if w := get(t, path); w.Header().Get("X-Robots-Tag") != "noindex" || !strings.Contains(w.Body.String(), `content="noindex"`) {
			t.Errorf("%s can be found: %s", path, w.Body)
		}
	}
	if w := get(t, "/robots.txt"); !strings.Contains(w.Body.String(), "Sitemap: https://dimmer.example/sitemap.xml") || strings.Contains(w.Body.String(), "Disallow") {
		t.Errorf("robots: %s", w.Body)
	}
	if w := get(t, "/sitemap.xml"); w.Header().Get("Content-Type") != "application/xml; charset=utf-8" || !strings.Contains(w.Body.String(), "<loc>https://dimmer.example/privacy</loc>") {
		t.Errorf("sitemap: %s", w.Body)
	}
}

func TestSecurityContact(t *testing.T) {
	got := get(t, "/.well-known/security.txt")
	_, rest, _ := strings.Cut(got.Body.String(), "Expires: ")
	date, _, _ := strings.Cut(rest, "\n")
	end, err := time.Parse(time.RFC3339, date)
	if err != nil || end.Before(time.Now()) || end.After(time.Now().AddDate(1, 0, 0)) || !strings.HasPrefix(got.Body.String(), "Contact: mailto:hi@dimmer.example\n") {
		t.Errorf("got %s", got.Body)
	}
}

func TestBoardYear(t *testing.T) {
	for date, want := range map[string]int{"2026-11-30": 2026, "2026-12-01": 2027, "2027-01-01": 2027} {
		day, err := time.Parse(time.DateOnly, date)
		if err != nil {
			t.Fatal(err)
		}
		if got := boardYear(day); got != want {
			t.Errorf("%s: got %d, want %d", date, got, want)
		}
	}
}
