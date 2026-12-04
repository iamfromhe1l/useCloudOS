package api

import (
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"

	"usecloudos/backend/internal/buildinfo"
)

func TestVersionContract(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	handler := New(nil, logger, buildinfo.Info{
		Version:   "v0.4.0",
		Commit:    "299a433e11d5",
		BuildTime: "2026-12-04T06:35:00Z",
	}).Handler()
	res := httptest.NewRecorder()
	handler.ServeHTTP(res, httptest.NewRequest(http.MethodGet, "/api/v1/version", nil))
	if res.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", res.Code)
	}
	if ct := res.Header().Get("Content-Type"); ct != "application/json" {
		t.Fatalf("Content-Type = %q, want application/json", ct)
	}
	var body map[string]string
	if err := json.Unmarshal(res.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode build identity: %v", err)
	}
	want := map[string]string{
		"version":    "v0.4.0",
		"commit":     "299a433e11d5",
		"build_time": "2026-12-04T06:35:00Z",
	}
	if len(body) != len(want) {
		t.Fatalf("fields = %v, want exactly %v", body, want)
	}
	for k, v := range want {
		if body[k] != v {
			t.Errorf("body[%q] = %v, want %v", k, body[k], v)
		}
	}
}
