//go:build linux

package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestPlanManagementPreservesLegacyScheduleAndRestarts(t *testing.T) {
	s := newFixture(t)
	const legacy = `{"source":"notes.txt","name":"Original","schedule":{"cadence":"6h","next":"2026-01-01T06:00:00Z"},"jobs":[{"kind":"backup","status":"succeeded","time":"2026-01-01T00:00:00Z","snapshot":"saved"}]}`
	if err := os.WriteFile(filepath.Join(s.data, "state.json"), []byte(legacy), 0600); err != nil {
		t.Fatal(err)
	}
	if err := s.load(); err != nil || s.state.Schedule == nil || s.state.Schedule.Paused {
		t.Fatalf("legacy schedule changed: %+v (%v)", s.state.Schedule, err)
	}
	now := scheduleTestTime.Add(time.Hour)
	update := func(plan *service, body string, at time.Time, want int) {
		t.Helper()
		response := httptest.NewRecorder()
		plan.managePlan(response, httptest.NewRequest("POST", "/plan?manage=1", strings.NewReader(body)), at)
		if response.Code != want {
			t.Fatalf("update %s: %d %s", body, response.Code, response.Body)
		}
	}
	s.cancel = func() { t.Error("management cancelled an active backup") }
	update(s, `{"name":" Updated ","paused":true}`, now, http.StatusNoContent)
	if s.state.Name != "Updated" || s.state.Source != "notes.txt" || !s.state.Schedule.Paused ||
		s.state.Jobs[0].Snapshot != "saved" || s.state.Schedule.Cadence != "6h" || s.cancel == nil {
		t.Fatalf("unexpected plan state: %+v", s.state)
	}
	restarted := newServiceFrom(s)
	if err := restarted.load(); err != nil {
		t.Fatal(err)
	}
	later := now.Add(48 * time.Hour)
	restarted.tickSchedule(later)
	if len(restarted.state.Jobs) != 1 || !restarted.state.Schedule.Paused || restarted.state.Name != "Updated" {
		t.Fatalf("paused interval produced work: %+v", restarted.state)
	}
	configureTestSchedule(t, restarted, later, "12h", http.StatusNoContent)
	if !restarted.state.Schedule.Paused {
		t.Fatal("frequency edit resumed a paused schedule")
	}
	update(restarted, `{"paused":false}`, later, http.StatusNoContent)
	next := later.Add(12 * time.Hour)
	restarted.tickSchedule(later)
	update(restarted, `{"paused":false}`, later.Add(time.Minute), http.StatusNoContent)
	if restarted.state.Schedule.Paused || !restarted.state.Schedule.Next.Equal(next) || len(restarted.state.Jobs) != 1 {
		t.Fatalf("resume replayed or moved the schedule: %+v", restarted.state)
	}
}

func TestPlanManagementIsScopedAndAtomic(t *testing.T) {
	s := newFixture(t)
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
	path := "/plan?manage=1&plan=" + first
	for _, request := range []struct {
		body string
		want int
	}{
		{`{"name":"Other","paused":true}`, http.StatusConflict},
		{`{"name":"Other","source":"different"}`, http.StatusBadRequest},
		{`{"name":"Other"}{}`, http.StatusBadRequest},
	} {
		if got := serveBackup(handler, "POST", path, request.body); got.Code != request.want {
			t.Fatalf("invalid update: %d %s", got.Code, got.Body)
		}
	}
	plan := registry.plans[first]
	if plan.state.Name != "First" {
		t.Fatal("invalid request partially renamed the plan")
	}
	configureTestSchedule(t, plan, scheduleTestTime, "6h", http.StatusNoContent)
	data := plan.data
	plan.data = filepath.Join(data, "missing")
	got := serveBackup(handler, "POST", path, `{"name":"Changed","paused":true}`)
	plan.data = data
	if got.Code != http.StatusInternalServerError || plan.state.Name != "First" || plan.state.Schedule.Paused {
		t.Fatalf("failed write partially changed the plan: %d %+v", got.Code, plan.state)
	}
	if got := serveBackup(handler, "POST", path, `{"name":"Changed","paused":true}`); got.Code != http.StatusNoContent {
		t.Fatalf("manage: %d %s", got.Code, got.Body)
	}
	if registry.plans[second].state.Name != "Second" || registry.plans[second].state.Schedule != nil {
		t.Fatal("another plan changed")
	}
}
