package planner_test

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/anthropics/anthropic-sdk-go/v2/option"

	"github.com/tanialapalelo/dimmer/internal/goals"
	"github.com/tanialapalelo/dimmer/internal/planner"
)

// claude stands in for the API and keeps the last request.
func claude(t *testing.T, status int, stop, text string) (*planner.Planner, *string) {
	t.Helper()
	var asked string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		asked = string(body)
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		if status != http.StatusOK {
			_, _ = w.Write([]byte(`{"type":"error","error":{"type":"invalid_request_error","message":"about: Secret goal"}}`))
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]any{
			"id": "msg_1", "type": "message", "role": "assistant", "model": "claude-opus-5-6", "stop_reason": stop,
			"content": []any{map[string]any{"type": "text", "text": text}}, "usage": map[string]any{"input_tokens": 1, "output_tokens": 1},
		})
	}))
	t.Cleanup(srv.Close)
	now := func() time.Time { return time.Date(2027, 1, 2, 0, 0, 0, 0, time.UTC) }
	return planner.New("test-key", now, option.WithBaseURL(srv.URL), option.WithMaxRetries(0)), &asked
}

const good = `{"topic":"money","line":"I save.","stepLow":"a","stepMedium":"b\nb","stepFull":"c","hasNumber":true,"start":0,"target":24000000,"unit":"IDR",
	"pieces":[{"title":"- Know my costs","pieces":["List them",""]},{"title":"- Pay it","pieces":[]},{"title":" ","pieces":[" "]}]}`

func TestPlan(t *testing.T) {
	p, asked := claude(t, 200, "end_turn", good)
	plan, err := p.Plan(context.Background(), planner.Request{Title: "Save 24 million", Deadline: "2027-12-31", PerWeek: 3})
	if err != nil {
		t.Fatal(err)
	}
	if plan.Topic != "money" || plan.StepMedium != "b b" || plan.Target != 24000000 || len(plan.Pieces) != 2 || plan.Pieces[1].Title != "Pay it" ||
		plan.Pieces[0].Title != "List them" {
		t.Fatalf("got %+v", plan)
	}
	for _, want := range []string{"Save 24 million", "2027-01-02", "2027-12-31", `"json_schema"`, `"fallbacks":"default"`} {
		if !strings.Contains(*asked, want) {
			t.Errorf("the request lacks %s", want)
		}
	}
}

func TestLongTextsAreCutAtAWord(t *testing.T) {
	p, _ := claude(t, 200, "end_turn", strings.Replace(good, "I save.", strings.Repeat("word ", 30), 1))
	plan, err := p.Plan(context.Background(), planner.Request{Title: "Save", PerWeek: 3})
	if err != nil || len(plan.Line) > 60 || !strings.HasSuffix(plan.Line, "word") {
		t.Fatalf("got %q, %v", plan.Line, err)
	}
}

func TestNoPlan(t *testing.T) {
	for name, c := range map[string]struct {
		status     int
		stop, text string
	}{
		"refused": {200, "refusal", ""}, "schema": {200, "schema_enforcement_failed", good}, "cut off": {200, "max_tokens", good[:40]},
		"not json": {200, "end_turn", "Sorry"}, "empty": {200, "end_turn", "{}"}, "error": {400, "", ""}, "busy": {529, "", ""},
	} {
		t.Run(name, func(t *testing.T) {
			p, _ := claude(t, c.status, c.stop, c.text)
			_, err := p.Plan(context.Background(), planner.Request{Title: "Secret goal", PerWeek: 3})
			if !errors.Is(err, planner.ErrFailed) || strings.Contains(err.Error(), "Secret") {
				t.Fatalf("got %v", err)
			}
		})
	}
}

func TestBadRequestsAreNotSent(t *testing.T) {
	p, asked := claude(t, 200, "end_turn", good)
	for _, in := range []planner.Request{{PerWeek: 3}, {Title: strings.Repeat("a", 81), PerWeek: 3}, {Title: "A"}, {Title: "A", PerWeek: 3, Deadline: "soon"}} {
		var invalid *goals.InvalidError
		if _, err := p.Plan(context.Background(), in); !errors.As(err, &invalid) {
			t.Errorf("%+v: got %v", in, err)
		}
	}
	if *asked != "" {
		t.Error("a bad request reached the API")
	}
}
