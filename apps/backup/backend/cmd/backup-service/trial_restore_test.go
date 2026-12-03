//go:build linux

package main

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"testing"
)

func TestTrialRestoreUsesBoundedStaging(t *testing.T) {
	s := newFixture(t)
	if s.engine == "" {
		t.Skip("set USECLOUD_TEST_RESTIC to a verified Restic binary")
	}
	source := filepath.Join(s.root, "notes.txt")
	const contents = "trial restore fixture"
	if err := os.WriteFile(source, []byte(contents), 0600); err != nil {
		t.Fatal(err)
	}
	registry, err := loadPlans(s)
	if err != nil {
		t.Fatal(err)
	}
	handler := registry.handler()
	first := createTestPlan(t, handler, `{"source":"notes.txt"}`)
	second := createTestPlan(t, handler, `{"source":"notes.txt"}`)
	id := waitForSnapshot(t, handler, first)
	route := "/restore?trial=1&snapshot=" + id + "&plan="
	if got := serveBackup(handler, "GET", route+second, ""); got.Code != http.StatusNotFound {
		t.Fatalf("cross-plan restore result: %d %s", got.Code, got.Body)
	}
	if got := serveBackup(handler, "GET", route+first+"&browse=1", ""); got.Code != http.StatusBadRequest {
		t.Fatalf("mixed restore modes: %d %s", got.Code, got.Body)
	}
	if !s.limits.download.acquire() {
		t.Fatal("could not occupy staging slot")
	}
	busy := serveBackup(handler, "GET", route+first, "")
	s.limits.download.release()
	if busy.Code != http.StatusConflict {
		t.Fatalf("trial bypassed staging limit: %d", busy.Code)
	}
	locks := filepath.Join(registry.plans[first].data, "repository", "locks")
	before, err := os.Stat(locks)
	if err != nil {
		t.Fatal(err)
	}
	got := serveBackup(handler, "GET", route+first, "")
	if after, err := os.Stat(locks); err != nil || !after.ModTime().Equal(before.ModTime()) {
		t.Fatalf("trial wrote to the repository lock directory: %v", err)
	}
	var result struct{ Bytes int }
	if got.Code != http.StatusOK || json.Unmarshal(got.Body.Bytes(), &result) != nil ||
		result.Bytes != len(contents) || got.Header().Get("Content-Disposition") != "" {
		t.Fatalf("trial result: %d %s", got.Code, got.Body)
	}
	if data, err := os.ReadFile(source); err != nil || string(data) != contents {
		t.Fatalf("source changed: %q %v", data, err)
	}
	if files, err := filepath.Glob(filepath.Join(registry.plans[first].data, ".restore-*")); err != nil || len(files) != 0 {
		t.Fatalf("leftover staging: %v %v", files, err)
	}
	if restored := serveBackup(handler, "GET", "/restore?snapshot="+id+"&plan="+first, ""); restored.Code != http.StatusOK || restored.Body.String() != contents {
		t.Fatalf("normal restore after trial: %d %s", restored.Code, restored.Body)
	}
}

func TestTrialRestoreRejectsFolderSnapshots(t *testing.T) {
	s := newFixture(t)
	if err := s.save(state{Source: "folder", SourceKind: directorySource, Jobs: []job{
		{Kind: "backup", Status: "succeeded", Snapshot: "folder-snapshot"},
	}}); err != nil {
		t.Fatal(err)
	}
	got := serveBackup(s.handler(), "GET", "/restore?trial=1&snapshot=folder-snapshot", "")
	if got.Code != http.StatusBadRequest {
		t.Fatalf("trial accepted a folder: %d %s", got.Code, got.Body)
	}
}
