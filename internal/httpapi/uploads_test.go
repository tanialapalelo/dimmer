package httpapi_test

import (
	"bytes"
	"image"
	"image/jpeg"
	"io"
	"net/http"
	"testing"
	"time"
)

// A photo is held in memory while it is saved, so many at once wait their turn.
func TestPhotosWaitTheirTurn(t *testing.T) {
	srv := newServer(t)
	c, _ := join(t, srv)
	id := addGoal(c)
	var photo bytes.Buffer
	if err := jpeg.Encode(&photo, image.NewGray(image.Rect(0, 0, 8, 8)), nil); err != nil {
		t.Fatal(err)
	}
	upload := func(body io.Reader) <-chan int {
		got := make(chan int, 1)
		req, err := http.NewRequest("PUT", srv.URL+"/api/goals/"+id+"/photo", body)
		if err != nil {
			t.Fatal(err)
		}
		req.AddCookie(c.cookie)
		go func() {
			resp, err := http.DefaultClient.Do(req)
			if err != nil {
				got <- 0
				return
			}
			_ = resp.Body.Close()
			got <- resp.StatusCode
		}()
		return got
	}

	var ends []*io.PipeWriter
	var slow []<-chan int
	for range 8 {
		r, w := io.Pipe()
		t.Cleanup(func() { _ = w.Close() }) // or the server waits for it forever when this fails
		slow = append(slow, upload(r))
		if _, err := w.Write(photo.Bytes()[:10]); err != nil {
			t.Fatal(err)
		}
		ends = append(ends, w)
	}
	time.Sleep(200 * time.Millisecond) // all eight are being read
	ninth := upload(bytes.NewReader(photo.Bytes()))
	select {
	case code := <-ninth:
		t.Fatalf("the ninth didn't wait: %d", code)
	case <-time.After(300 * time.Millisecond):
	}
	for i, w := range ends {
		if _, err := w.Write(photo.Bytes()[10:]); err != nil {
			t.Fatal(err)
		}
		_ = w.Close()
		if code := <-slow[i]; code != 204 {
			t.Errorf("upload %d: %d", i, code)
		}
	}
	if code := <-ninth; code != 204 {
		t.Errorf("the ninth: %d", code)
	}
}
