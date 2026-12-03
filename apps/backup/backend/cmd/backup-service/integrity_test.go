//go:build linux

package main

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestIntegrityResultsPersistPerPlan(t *testing.T) {
	s := newFixture(t)
	if s.engine == "" {
		t.Skip("set USECLOUD_TEST_RESTIC to a verified Restic binary")
	}
	if err := os.WriteFile(filepath.Join(s.root, "notes.txt"), []byte("fixture"), 0600); err != nil {
		t.Fatal(err)
	}
	registry, err := loadPlans(s)
	if err != nil {
		t.Fatal(err)
	}
	handler := registry.handler()
	first := createTestPlan(t, handler, `{"name":"First","source":"notes.txt"}`)
	second := createTestPlan(t, handler, `{"name":"Second","source":"notes.txt"}`)
	waitForSnapshot(t, handler, first)

	read := func(handler http.Handler, plan string) state {
		t.Helper()
		res := serveBackup(handler, "GET", "/state?plan="+plan, "")
		var current state
		if err := json.Unmarshal(res.Body.Bytes(), &current); res.Code != http.StatusOK || err != nil {
			t.Fatalf("read state: %d %s", res.Code, res.Body)
		}
		return current
	}
	check := func(plan, expected string) job {
		t.Helper()
		if res := serveBackup(handler, "POST", "/check?plan="+plan, ""); res.Code != http.StatusNoContent {
			t.Fatalf("start check: %d %s", res.Code, res.Body)
		}
		deadline := time.Now().Add(20 * time.Second)
		for time.Now().Before(deadline) {
			current := read(handler, plan)
			if len(current.Jobs) > 0 && current.Jobs[0].Status != "running" {
				result := current.Jobs[0]
				if result.Kind != "check" || result.Status != expected || result.Time.IsZero() {
					t.Fatalf("unexpected integrity result: %+v", result)
				}
				return result
			}
			time.Sleep(25 * time.Millisecond)
		}
		t.Fatal("integrity check timed out")
		return job{}
	}

	passed := check(first, "succeeded")
	if other := read(handler, second); len(other.Jobs) != 0 {
		t.Fatalf("check leaked across plans: %+v", other.Jobs)
	}
	failed := check(second, "failed") // This plan has no initialized repository.
	restarted, err := loadPlans(newServiceFrom(s))
	if err != nil {
		t.Fatal(err)
	}
	for _, item := range []struct {
		plan string
		want job
	}{{first, passed}, {second, failed}} {
		got := read(restarted.handler(), item.plan).Jobs[0]
		if got.Kind != item.want.Kind || got.Status != item.want.Status || !got.Time.Equal(item.want.Time) {
			t.Fatalf("lost result across reload: %+v", got)
		}
	}
}

func newServiceFrom(s *service) *service {
	return &service{data: s.data, root: s.root, engine: s.engine, lifetime: s.lifetime, limits: newOperationLimits()}
}

func TestLegacyRunningIntegrityCheckBecomesInterrupted(t *testing.T) {
	s := newFixture(t)
	const legacy = `{"source":"notes.txt","jobs":[{"kind":"check","status":"running","time":"2026-01-01T12:00:00Z"}]}`
	if err := os.WriteFile(filepath.Join(s.data, "state.json"), []byte(legacy), 0600); err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 2; i++ {
		restarted := newServiceFrom(s)
		if err := restarted.load(); err != nil {
			t.Fatal(err)
		}
		got := restarted.state.Jobs[0]
		if got.Kind != "check" || got.Status != "interrupted" || got.Time.Format(time.RFC3339) != "2026-01-01T12:00:00Z" {
			t.Fatalf("unexpected legacy check: %+v", got)
		}
	}
}
