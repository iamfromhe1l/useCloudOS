package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestLatestOperationSummary(t *testing.T) {
	if latestOperationSummary(nil, false) != nil {
		t.Fatal("empty history must not invent an operation")
	}
	at := time.Date(2026, 12, 4, 12, 0, 0, 0, time.FixedZone("fixture", 3*3600))
	tests := []struct {
		name, kind, status, wantKind, wantStatus string
		active                                   bool
	}{
		{"live", "backup", "running", "backup", "running", true},
		{"stale", "backup", "running", "backup", "unknown", false},
		{"completed", "check", "succeeded", "check", "succeeded", false},
		{"scheduled skip", "backup", "skipped", "backup", "skipped", false},
		{"interrupted", "backup", "interrupted", "backup", "interrupted", false},
		{"unexpected kind", "other", "succeeded", "unknown", "unknown", true},
		{"unexpected status", "check", "done", "check", "unknown", false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := latestOperationSummary([]job{
				{Kind: tt.kind, Status: tt.status, Time: at},
				{Kind: "backup", Status: "failed"},
			}, tt.active)
			if got.Kind != tt.wantKind || got.Status != tt.wantStatus {
				t.Fatalf("unexpected summary: %+v", got)
			}
			if tt.status == "skipped" {
				b, err := json.Marshal(got)
				if err != nil || string(b) != `{"kind":"backup","status":"skipped"}` {
					t.Fatalf("skipped must omit startedAt: %s, %v", b, err)
				}
			} else if got.StartedAt == nil || !got.StartedAt.Equal(at) || got.StartedAt.Location() != time.UTC {
				t.Fatalf("unexpected summary timestamp: %+v", got)
			}
		})
	}
}

func TestStateAddsMinimalOperationSummary(t *testing.T) {
	s := &service{state: state{Jobs: []job{
		{Kind: "backup", Status: "failed", Snapshot: "sample-snapshot", Error: "sample-private"},
	}}}
	w := httptest.NewRecorder()
	s.handler().ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/state", nil))
	if w.Code != http.StatusOK || w.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("unexpected response: %s", w.Result().Status)
	}
	var out struct {
		LatestOperation json.RawMessage `json:"latestOperation"`
		Jobs            []job           `json:"jobs"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil {
		t.Fatal(err)
	}
	if got, want := string(out.LatestOperation), `{"kind":"backup","status":"failed"}`; got != want {
		t.Fatalf("summary %s, want %s", got, want)
	}
	if len(out.Jobs) != 1 || out.Jobs[0].Snapshot != "sample-snapshot" {
		t.Fatal("existing Backup API changed")
	}
}
