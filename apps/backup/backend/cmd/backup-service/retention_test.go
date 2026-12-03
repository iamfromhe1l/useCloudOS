//go:build linux

package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestRetentionPreview(t *testing.T) {
	now := time.Date(2026, 1, 5, 0, 0, 0, 0, time.UTC)
	jobs := []job{
		{Kind: "backup", Status: "failed", Snapshot: "failed"},
		{Kind: "backup", Status: "skipped", Scheduled: true},
		{Kind: "backup", Status: "succeeded", Scheduled: true, Snapshot: "latest", Time: now.Add(-time.Hour)},
		{Kind: "check", Status: "succeeded"},
		{Kind: "backup", Status: "succeeded", Snapshot: "older", Time: now},
		{Kind: "backup", Status: "succeeded", Snapshot: "latest"},
	}
	for _, tc := range []struct {
		name      string
		limit     int
		keepOlder bool
	}{
		{"unlimited", 0, true},
		{"keep latest", 1, false},
		{"more than available", 4, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			points := previewRetention(jobs, tc.limit)
			if len(points) != 2 || points[0].Snapshot != "latest" || !points[0].Keep ||
				points[1].Snapshot != "older" || points[1].Keep != tc.keepOlder {
				t.Fatalf("unexpected preview: %+v", points)
			}
		})
	}
	if points := previewRetention(nil, 1); points == nil || len(points) != 0 {
		t.Fatalf("empty preview must encode as an array: %#v", points)
	}
}

func TestRetentionPolicyIsPlanScopedAndPreservesHistory(t *testing.T) {
	dir := t.TempDir()
	legacyDir := filepath.Join(dir, "legacy")
	otherDir := filepath.Join(dir, "other")
	for _, path := range []string{legacyDir, otherDir} {
		if err := os.Mkdir(path, 0700); err != nil {
			t.Fatal(err)
		}
	}
	legacy := &service{data: legacyDir, engine: "/missing-restic"}
	legacyState := []byte(`{"source":"legacy.txt","jobs":[{"kind":"backup","status":"succeeded","time":"2026-01-01T00:00:00Z","snapshot":"latest"},{"kind":"backup","status":"succeeded","time":"2025-12-01T00:00:00Z","snapshot":"earlier"}]}`)
	if err := os.WriteFile(filepath.Join(legacyDir, "state.json"), legacyState, 0600); err != nil {
		t.Fatal(err)
	}
	if err := legacy.load(); err != nil {
		t.Fatal(err)
	}
	other := &service{data: otherDir, engine: "/missing-restic"}
	next := legacy.state
	next.Source = "other.txt"
	next.Schedule = &backupSchedule{Cadence: "weekly", Next: time.Date(2026, 1, 7, 0, 0, 0, 0, time.UTC)}
	if err := other.save(next); err != nil {
		t.Fatal(err)
	}
	const id = "other"
	registry := &planRegistry{legacy: legacy, plans: map[string]*service{id: other}}
	handler := registry.handler()
	do := func(method, path, body string) *httptest.ResponseRecorder {
		t.Helper()
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, httptest.NewRequest(method, path, strings.NewReader(body)))
		return w
	}

	path := "/plan?plan=" + id + "&retention=1"
	for _, invalid := range []string{`{}`, `{"keepLast":null}`, `{"keepLast":-1}`, `{"keepLast":1001}`, `{"keepLast":1.5}`, `{"keepLast":1}{}`} {
		if w := do(http.MethodPost, path, invalid); w.Code != http.StatusBadRequest {
			t.Fatalf("accepted %s: %d %s", invalid, w.Code, w.Body.String())
		}
	}
	if w := do(http.MethodPost, path, `{"keepLast":1}`); w.Code != http.StatusNoContent {
		t.Fatalf("saving policy: %d %s", w.Code, w.Body.String())
	}
	reloaded := &service{data: otherDir}
	if err := reloaded.load(); err != nil {
		t.Fatal(err)
	}
	if reloaded.state.KeepLast != 1 || *reloaded.state.Schedule != *next.Schedule || len(reloaded.state.Jobs) != 2 {
		t.Fatalf("reloaded state: %+v", reloaded.state)
	}
	for _, query := range []string{"", "?plan=" + id} {
		w := do(http.MethodGet, "/state"+query, "")
		var body struct {
			RetentionPreview []retentionPoint
		}
		if err := json.Unmarshal(w.Body.Bytes(), &body); w.Code != http.StatusOK || err != nil ||
			len(body.RetentionPreview) != 2 || !body.RetentionPreview[0].Keep ||
			body.RetentionPreview[1].Keep != (query == "") {
			t.Fatalf("preview %q: %d %s", query, w.Code, w.Body.String())
		}
	}
	if w := do(http.MethodPost, path, `{"keepLast":0}`); w.Code != http.StatusNoContent || other.state.KeepLast != 0 {
		t.Fatalf("clearing policy: %d %s", w.Code, w.Body.String())
	}
}
