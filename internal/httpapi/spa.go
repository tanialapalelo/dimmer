package httpapi

import (
	"bytes"
	"fmt"
	"html"
	"io/fs"
	"net/http"
	"path"
	"strconv"
	"strings"
	"time"
)

const placeholderPage = `<!doctype html><meta charset="utf-8"><title>Dimmer</title>
<p>The web app is not built. Run <code>make web</code>, then rebuild the server.</p>`

// page is what a search engine or a shared link shows of an address.
type page struct {
	title, about string
	language     string // "id", or empty for English
	hidden       bool   // not for search engines
}

// The addresses the app has. {year} is the year a new board is for.
var pages = map[string]page{
	"/": {title: "Dimmer: a {year} vision board with one small step a day",
		about: "Make a vision board for {year}. Dimmer turns every goal into small steps, picks the days, fits them to your energy and shows whether you are getting closer."},
	"/id": {language: "id", title: "Dimmer: vision board {year}, satu langkah kecil tiap hari",
		about: "Buat vision board untuk {year}. Dimmer memecah resolusimu jadi langkah kecil, memilihkan harinya, menyesuaikan dengan energimu, dan menunjukkan apakah kamu makin dekat."},
	"/privacy": {title: "Privacy | Dimmer",
		about: "What Dimmer saves, who can see it, and how to take it along or delete it. No name, no email and no ads."},
	"/restore": {title: "Open your board | Dimmer", about: "Opens your board on another phone.", hidden: true},
}

// languages tells search engines that the front page is there in two languages.
const languages = `<link rel="alternate" hreflang="en" href="%s/" /><link rel="alternate" hreflang="id" href="%s/id" /><link rel="alternate" hreflang="x-default" href="%s/" />`

var lost = page{title: "Not found | Dimmer", about: "There is nothing at this address.", hidden: true}

// spaHandler serves the built web app. Real files (JS, CSS, icons) are served
// as they are; any other path outside assets/ gets the page, with its own title
// and, when the app has no such address, the status 404.
func spaHandler(static fs.FS, site, contact, countID string, ai bool) http.Handler {
	index, err := []byte(nil), fs.ErrNotExist
	if static != nil {
		index, err = fs.ReadFile(static, "index.html")
	}
	if err != nil {
		return http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			_, _ = w.Write([]byte(placeholderPage))
		})
	}

	site = strings.TrimRight(site, "/")
	files := http.FileServerFS(static)
	mux := http.NewServeMux()
	mux.HandleFunc("GET /robots.txt", func(w http.ResponseWriter, _ *http.Request) {
		// Nothing is blocked: a search engine has to ask /api/me to see the front
		// page, and what is private answers nobody without a session.
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		_, _ = fmt.Fprintf(w, "User-agent: *\nAllow: /\n\nSitemap: %s/sitemap.xml\n", site)
	})
	mux.HandleFunc("GET /sitemap.xml", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/xml; charset=utf-8")
		at := html.EscapeString(site)
		_, _ = fmt.Fprintf(w, `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>%s/</loc></url>
  <url><loc>%s/id</loc></url>
  <url><loc>%s/privacy</loc></url>
</urlset>
`, at, at, at)
	})
	// Where to tell about a security problem (RFC 9116). It must have an
	// end date, so that one moves along for as long as the server runs.
	mux.HandleFunc("GET /.well-known/security.txt", func(w http.ResponseWriter, r *http.Request) {
		if contact == "" {
			servePage(w, r, index, site, contact, countID, ai, r.URL.Path)
			return
		}
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.Header().Set("Cache-Control", "no-cache")
		_, _ = fmt.Fprintf(w, "Contact: %s\nExpires: %s\nPreferred-Languages: en, id\nCanonical: %s/.well-known/security.txt\n",
			contact, time.Now().UTC().AddDate(0, 6, 0).Format(time.RFC3339), site)
	})
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		clean := path.Clean("/" + r.URL.Path)
		name := strings.TrimPrefix(clean, "/")
		if name == "" || name == "index.html" {
			servePage(w, r, index, site, contact, countID, ai, "/")
			return
		}
		// A folder is no file, and its list of files is nobody's business.
		if info, err := fs.Stat(static, name); err != nil || info.IsDir() {
			// A script from an older version: the page in its place would be
			// kept by the browser as if it were the script.
			if strings.HasPrefix(name, "assets") {
				http.NotFound(w, r)
				return
			}
			servePage(w, r, index, site, contact, countID, ai, clean)
			return
		}

		switch name {
		case "manifest.webmanifest":
			w.Header().Set("Content-Type", "application/manifest+json")
		case "sw.js":
			w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
			// Cloudflare keeps scripts for hours, and an old one here holds back a fix.
			w.Header().Set("CDN-Cache-Control", "no-store")
		}
		if strings.HasPrefix(name, "assets/") {
			// Vite puts a content hash in every asset name, so they never change.
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		} else {
			w.Header().Set("Cache-Control", "no-cache")
		}
		files.ServeHTTP(w, r)
	})
	return mux
}

// servePage fills in what index.html says about the address that was asked for.
func servePage(w http.ResponseWriter, r *http.Request, index []byte, site, contact, countID string, ai bool, at string) {
	p, known := pages[at]
	status := http.StatusOK
	if !known {
		p, at, status = lost, "/", http.StatusNotFound
	}
	robots := "index, follow, max-image-preview:large"
	if p.hidden {
		robots = "noindex"
		w.Header().Set("X-Robots-Tag", robots)
	}
	plans := "" // whether the privacy page has to speak of AI
	if ai {
		plans = "on"
	}
	lang, locale, others := "en", "en_US", ""
	if p.language == "id" {
		lang, locale = "id", "id_ID"
	}
	if at == "/" && known || p.language != "" {
		others = strings.ReplaceAll(languages, "%s", html.EscapeString(site))
	}
	year := strconv.Itoa(boardYear(time.Now()))
	fill := func(text string) string { return html.EscapeString(strings.ReplaceAll(text, "{year}", year)) }
	filled := strings.NewReplacer(
		"%TITLE%", fill(p.title), "%ABOUT%", fill(p.about), "%URL%", html.EscapeString(site+at),
		"%SITE%", html.EscapeString(site), "%ROBOTS%", robots, "%YEAR%", year, "%CONTACT%", html.EscapeString(contact), "%AI%", plans, "%LANG%", lang, "%LOCALE%", locale, "<!--LANGUAGES-->", others, "%COUNT%", html.EscapeString(countID),
	).Replace(string(index))
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(status)
	if r.Method != http.MethodHead {
		_, _ = bytes.NewBufferString(filled).WriteTo(w)
	}
}

// boardYear is the year a new board is for: in December already the next one.
func boardYear(now time.Time) int {
	if now.Month() == time.December {
		return now.Year() + 1
	}
	return now.Year()
}
