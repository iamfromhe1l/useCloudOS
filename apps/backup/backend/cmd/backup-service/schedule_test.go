//go:build linux

package main

import (
	"bytes"
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"
)

var scheduleTestTime = time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)

func configureTestSchedule(t *testing.T, s *service, at time.Time, cadence string, expected int) {
	t.Helper()
	w := httptest.NewRecorder()
	r := httptest.NewRequest("POST", "/plan?schedule=1", bytes.NewBufferString(`{"cadence":"`+cadence+`"}`))
	s.configureSchedule(w, r, at)
	if w.Code != expected {
		t.Fatalf("configure %s: got %d, expected %d (%s)", cadence, w.Code, expected, w.Body)
	}
}

func TestScheduleSettingsAreOptInAndIdempotent(t *testing.T) {
	s := newFixture(t)
	configureTestSchedule(t, s, scheduleTestTime, "6h", http.StatusConflict)
	if err := s.save(state{Source: "notes.txt"}); err != nil {
		t.Fatal(err)
	}
	if err := s.load(); err != nil || s.state.Schedule != nil {
		t.Fatalf("legacy default was not manual: %v", err)
	}
	configureTestSchedule(t, s, scheduleTestTime, "hourly", http.StatusBadRequest)
	configureTestSchedule(t, s, scheduleTestTime, "6h", http.StatusNoContent)
	next := scheduleTestTime.Add(6 * time.Hour)
	configureTestSchedule(t, s, scheduleTestTime.Add(time.Hour), "6h", http.StatusNoContent)
	if !s.state.Schedule.Next.Equal(next) {
		t.Fatal("saving the same frequency moved the next run")
	}
	configureTestSchedule(t, s, scheduleTestTime.Add(time.Hour), "daily", http.StatusNoContent)
	if !s.state.Schedule.Next.Equal(scheduleTestTime.Add(25 * time.Hour)) {
		t.Fatal("new frequency did not reset the next run")
	}
	configureTestSchedule(t, s, scheduleTestTime, "manual", http.StatusNoContent)
	if err := s.load(); err != nil || s.state.Schedule != nil {
		t.Fatalf("manual mode was not persisted: %v", err)
	}
}

func TestScheduleUpdateThroughRegistryIsPlanScoped(t *testing.T) {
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
	response := serveBackup(handler, "POST", "/plan?plan="+first+"&schedule=1", `{"cadence":"weekly"}`)
	if response.Code != http.StatusNoContent {
		t.Fatalf("schedule update returned %d: %s", response.Code, response.Body)
	}
	if schedule := registry.plans[first].state.Schedule; schedule == nil || schedule.Cadence != "weekly" {
		t.Fatal("selected plan did not save its schedule")
	}
	if registry.plans[second].state.Schedule != nil || s.state.Schedule != nil {
		t.Fatal("schedule update changed another plan")
	}
}

func TestSchedulerDefersBusyPlanAndClaimsOnlyOnce(t *testing.T) {
	s := newFixture(t)
	next := scheduleTestTime
	// An unavailable removable repository makes the operation fail without
	// needing a real engine, and exercises the no-fallback failure path.
	if err := s.save(state{
		Source: "notes.txt", Destination: "media", MediaID: "usecloud-unavailable",
		Schedule: &backupSchedule{Cadence: "6h", Next: next},
	}); err != nil {
		t.Fatal(err)
	}
	s.tickSchedule(next.Add(-time.Second))
	if len(s.state.Jobs) != 0 {
		t.Fatal("scheduled backup started early")
	}
	if !s.limits.repository.acquire() {
		t.Fatal("failed to simulate another operation")
	}
	s.tickSchedule(next)
	if !s.state.Schedule.Next.Equal(next) || len(s.state.Jobs) != 0 {
		t.Fatal("busy repository consumed a due schedule")
	}
	s.limits.repository.release()

	s.tickSchedule(next.Add(time.Second))
	s.tickSchedule(next.Add(time.Minute))
	deadline := time.Now().Add(3 * time.Second)
	var current state
	for time.Now().Before(deadline) {
		s.mu.Lock()
		current = s.state
		s.mu.Unlock()
		if len(current.Jobs) == 1 && current.Jobs[0].Status == "failed" {
			break
		}
		time.Sleep(5 * time.Millisecond)
	}
	if len(current.Jobs) != 1 || current.Jobs[0].Status != "failed" ||
		!current.Jobs[0].Scheduled || current.Jobs[0].Error != errMediaUnavailable.Error() {
		t.Fatalf("unexpected scheduled result: %+v", current.Jobs)
	}
	if !current.Schedule.Next.Equal(next.Add(6 * time.Hour)) {
		t.Fatal("claimed run did not advance the schedule")
	}
	if _, err := os.Stat(filepath.Join(s.data, "repository")); !os.IsNotExist(err) {
		t.Fatal("unavailable media used a local fallback")
	}

	restarted := &service{data: s.data, lifetime: context.Background(), limits: newOperationLimits()}
	if err := restarted.load(); err != nil {
		t.Fatal(err)
	}
	restarted.tickSchedule(next.Add(time.Minute))
	if len(restarted.state.Jobs) != 1 {
		t.Fatal("restart repeated the claimed scheduled backup")
	}
}

func TestSchedulerCollapsesExpiredWindows(t *testing.T) {
	s := newFixture(t)
	next := scheduleTestTime
	if err := s.save(state{Source: "notes.txt", Schedule: &backupSchedule{Cadence: "6h", Next: next}}); err != nil {
		t.Fatal(err)
	}
	now := next.Add(18*time.Hour + 11*time.Minute)
	s.tickSchedule(now)
	s.tickSchedule(now.Add(time.Minute))
	if len(s.state.Jobs) != 1 || s.state.Jobs[0].Status != "skipped" || !s.state.Jobs[0].Scheduled {
		t.Fatalf("expected one skipped record: %+v", s.state.Jobs)
	}
	if !s.state.Schedule.Next.Equal(next.Add(24 * time.Hour)) {
		t.Fatal("missed windows shifted the schedule")
	}
}

func TestRestartInterruptsScheduledJobWithoutRepeatingIt(t *testing.T) {
	s := newFixture(t)
	if err := s.save(state{
		Source: "notes.txt", Schedule: &backupSchedule{Cadence: "daily", Next: scheduleTestTime.Add(24 * time.Hour)},
		Jobs: []job{{Kind: "backup", Status: "running", Scheduled: true, Time: scheduleTestTime}},
	}); err != nil {
		t.Fatal(err)
	}
	if err := s.load(); err != nil {
		t.Fatal(err)
	}
	s.tickSchedule(scheduleTestTime.Add(time.Hour))
	if len(s.state.Jobs) != 1 || s.state.Jobs[0].Status != "interrupted" || !s.state.Jobs[0].Scheduled {
		t.Fatalf("unexpected state after restart: %+v", s.state.Jobs)
	}
}
