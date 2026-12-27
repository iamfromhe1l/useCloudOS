//go:build linux

package main

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestScheduleRejectsIncompleteCommands(t *testing.T) {
	for _, tail := range []string{`{"cadence":"daily"}`, "!", strings.Repeat(" ", 2048)} {
		s := newFixture(t)
		first := &backupSchedule{Cadence: "6h", Next: scheduleTestTime, Paused: true}
		if err := s.save(state{Source: "notes", Schedule: first}); err != nil {
			t.Fatal(err)
		}
		w := httptest.NewRecorder()
		s.handler().ServeHTTP(w, httptest.NewRequest("POST", "/plan?schedule=1", bytes.NewBufferString(`{"cadence":"manual"}`+tail)))
		if w.Code != http.StatusBadRequest || s.state.Schedule != first {
			t.Errorf("tail length %d: got %d, schedule %+v", len(tail), w.Code, s.state.Schedule)
		}
	}
}

func TestScheduleDistantBoundaryAndRollback(t *testing.T) {
	for _, cadence := range []string{"6h", "12h", "daily", "weekly"} {
		s := newFixture(t)
		// 400 Gregorian years are an exact number of weeks, beyond a Duration.
		first := time.Date(1626, 1, 1, 3, 4, 5, 123456789, time.UTC)
		now := first.AddDate(400, 0, 0)
		if err := s.save(state{Source: "notes", Schedule: &backupSchedule{Cadence: cadence, Next: first}, Jobs: []job{{Kind: "backup", Status: "running", Scheduled: true, Time: first.Add(-cadenceDuration(cadence))}}}); err != nil {
			t.Fatal(err)
		}
		if err := s.load(); err != nil {
			t.Fatal(err)
		}
		s.tickSchedule(now)
		want := now.Add(cadenceDuration(cadence))
		if !s.state.Schedule.Next.Equal(want) {
			t.Errorf("%s: got %v want %v", cadence, s.state.Schedule.Next, want)
		}
		s.tickSchedule(now.Add(-24 * time.Hour))
		if len(s.state.Jobs) != 2 || s.state.Jobs[0].Status != "skipped" || s.state.Jobs[1].Status != "interrupted" {
			t.Fatalf("history: %+v", s.state.Jobs)
		}
	}
}

func TestScheduleInvalidClockKeepsPlan(t *testing.T) {
	for _, now := range []time.Time{{}, time.Date(9999, 12, 31, 23, 0, 0, 0, time.UTC)} {
		s := newFixture(t)
		first := &backupSchedule{Cadence: "daily", Next: scheduleTestTime, Paused: true}
		if err := s.save(state{Source: "notes", Name: "original", Schedule: first}); err != nil {
			t.Fatal(err)
		}
		configureTestSchedule(t, s, now, "weekly", http.StatusServiceUnavailable)
		w := httptest.NewRecorder()
		s.managePlan(w, httptest.NewRequest("POST", "/plan?manage=1", bytes.NewBufferString(`{"paused":false,"name":"changed"}`)), now)
		if w.Code != http.StatusServiceUnavailable || s.state.Name != "original" || s.state.Schedule != first {
			t.Fatal("invalid resume changed plan")
		}
		configureTestSchedule(t, s, now, "manual", http.StatusNoContent)
	}
}

func TestScheduleUnrepresentableAdvanceDoesNotClaim(t *testing.T) {
	s := newFixture(t)
	now := time.Date(9999, 12, 31, 23, 0, 0, 0, time.UTC)
	first := &backupSchedule{Cadence: "6h", Next: now}
	if err := s.save(state{Source: "notes", Schedule: first}); err != nil {
		t.Fatal(err)
	}
	s.tickSchedule(now)
	if s.scheduleError != scheduleTimeError || s.state.Schedule != first || len(s.state.Jobs) != 0 {
		t.Fatal("claimed without a persistable deadline")
	}
	configureTestSchedule(t, s, scheduleTestTime, "daily", http.StatusNoContent)
	if s.scheduleError != "" {
		t.Fatal("error remained after valid reschedule")
	}
}

func TestScheduleClockRecoveryBeforeDue(t *testing.T) {
	s := newFixture(t)
	first := &backupSchedule{Cadence: "daily", Next: scheduleTestTime}
	if err := s.save(state{Source: "notes", Schedule: first}); err != nil {
		t.Fatal(err)
	}
	registry := planRegistry{legacy: s}
	registry.tickSchedules(time.Date(9999, 12, 31, 23, 0, 0, 0, time.UTC))
	if s.scheduleError != scheduleTimeError {
		t.Fatal("missing clock error")
	}
	registry.tickSchedules(scheduleTestTime.Add(-time.Minute))
	if s.scheduleError != "" || s.state.Schedule != first || len(s.state.Jobs) != 0 {
		t.Fatal("clock correction should clear only the clock warning")
	}
	s.scheduleError = scheduleSaveError
	registry.tickSchedules(scheduleTestTime.Add(-time.Second))
	if s.scheduleError != scheduleSaveError {
		t.Fatal("lost persistence warning")
	}
}

func TestScheduleSaveFailureSurvivesClockCorrection(t *testing.T) {
	s := newFixture(t)
	original := s.data
	first := &backupSchedule{Cadence: "daily", Next: scheduleTestTime}
	s.state = state{Source: "notes", Schedule: first}
	registry := planRegistry{legacy: s}
	s.data = original + "/missing"
	due := scheduleTestTime.Add(24 * time.Hour)
	for _, now := range []time.Time{due, time.Date(9999, 12, 31, 23, 0, 0, 0, time.UTC), scheduleTestTime.Add(-time.Minute)} {
		registry.tickSchedules(now)
		if s.scheduleError != scheduleSaveError || s.state.Schedule != first || len(s.state.Jobs) != 0 {
			t.Fatalf("at %v: lost persistence warning or advanced state: %q", now, s.scheduleError)
		}
	}
	s.data = original
	registry.tickSchedules(due)
	if s.scheduleError != "" || len(s.state.Jobs) != 1 || s.state.Jobs[0].Status != "skipped" {
		t.Fatal("successful save should clear the warning and persist one skip")
	}
}
