package httpapi

import (
	"net/http/httptest"
	"testing"
	"testing/fstest"
)

// A missing script must not come back as the page: a browser would keep it.
func TestMissingAssetIsNotThePage(t *testing.T) {
	h := spaHandler(fstest.MapFS{"index.html": {Data: []byte("page")}, "assets/a.js": {Data: []byte("app")}})
	for path, want := range map[string]int{"/": 200, "/restore": 200, "/assets/a.js": 200, "/assets/old.js": 404} {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
		if w.Code != want {
			t.Errorf("%s: got %d, want %d", path, w.Code, want)
		}
	}
}
