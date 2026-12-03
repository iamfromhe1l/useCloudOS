//go:build linux

package main

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"sort"
	"time"
)

type backupSchedule struct {
	Cadence string    `json:"cadence"`
	Next    time.Time `json:"next"`
	Paused  bool      `json:"paused,omitempty"`
}

var errRepositoryBusy = errors.New("a backup operation is already running")

const scheduleSaveError = "Could not save the scheduled operation. Check Backup app storage."

func cadenceDuration(cadence string) time.Duration {
	switch cadence {
	case "6h":
		return 6 * time.Hour
	case "12h":
		return 12 * time.Hour
	case "daily":
		return 24 * time.Hour
	case "weekly":
		return 7 * 24 * time.Hour
	default:
		return 0
	}
}

func (s *service) configureSchedule(w http.ResponseWriter, r *http.Request, now time.Time) {
	var input struct {
		Cadence string `json:"cadence"`
	}
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2048))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&input); err != nil {
		http.Error(w, "Invalid schedule.", http.StatusBadRequest)
		return
	}
	duration := cadenceDuration(input.Cadence)
	if duration == 0 && input.Cadence != "manual" {
		http.Error(w, "Choose a supported backup schedule.", http.StatusBadRequest)
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.state.Source == "" {
		http.Error(w, "Save a backup plan first.", http.StatusConflict)
		return
	}

	current := s.state.Schedule
	if current == nil && duration == 0 || current != nil && current.Cadence == input.Cadence {
		w.WriteHeader(http.StatusNoContent)
		return
	}

	next := s.state
	next.Schedule = nil
	if duration != 0 {
		next.Schedule = &backupSchedule{Cadence: input.Cadence, Next: now.UTC().Add(duration), Paused: current != nil && current.Paused}
	}
	if err := s.save(next); err != nil {
		if isCapacityError(err) {
			http.Error(w, errStagingSpace.Error(), http.StatusInsufficientStorage)
			return
		}
		http.Error(w, "Could not save the schedule.", http.StatusInternalServerError)
		return
	}
	s.scheduleError = ""
	w.WriteHeader(http.StatusNoContent)
}

func (s *service) tickSchedule(now time.Time) {
	s.mu.Lock()
	defer s.mu.Unlock()
	current := s.state.Schedule
	if current == nil || current.Paused || now.Before(current.Next) || s.cancel != nil || s.lifetime.Err() != nil {
		return
	}

	interval := cadenceDuration(current.Cadence)
	if interval == 0 {
		return
	}
	elapsed := now.Sub(current.Next)
	if elapsed >= interval {
		// Collapse expired intervals into one record. Resume at the next
		// boundary instead of starting a backlog of old jobs.
		next := s.state
		next.Schedule = &backupSchedule{Cadence: current.Cadence, Next: now.UTC().Add(interval - elapsed%interval)}
		next.Jobs = append([]job{{
			Kind: "backup", Status: "skipped", Time: now.UTC(), Scheduled: true,
			Error: "Scheduled backup window expired. Use Back up now to make a copy before the next run.",
		}}, next.Jobs...)
		s.reportScheduleSave(s.save(next))
		return
	}

	next := &backupSchedule{Cadence: current.Cadence, Next: current.Next.Add(interval)}
	err := s.startJob("backup", now.UTC(), next)
	if !errors.Is(err, errRepositoryBusy) {
		s.reportScheduleSave(err)
	}
}

func (s *service) reportScheduleSave(err error) {
	if err == nil {
		s.scheduleError = ""
		return
	}
	if s.scheduleError == "" {
		log.Print("backup scheduler could not persist an operation")
	}
	s.scheduleError = scheduleSaveError
}

func (p *planRegistry) tickSchedules(now time.Time) {
	type duePlan struct {
		plan *service
		next time.Time
	}
	p.mu.RLock()
	candidates := make([]duePlan, 0, len(p.plans)+1)
	add := func(plan *service) {
		plan.mu.Lock()
		defer plan.mu.Unlock()
		if schedule := plan.state.Schedule; schedule != nil && !schedule.Paused && !now.Before(schedule.Next) {
			candidates = append(candidates, duePlan{plan, schedule.Next})
		}
	}
	add(p.legacy)
	for _, plan := range p.plans {
		add(plan)
	}
	p.mu.RUnlock()

	sort.Slice(candidates, func(i, j int) bool {
		if candidates[i].next.Equal(candidates[j].next) {
			return candidates[i].plan.id < candidates[j].plan.id
		}
		return candidates[i].next.Before(candidates[j].next)
	})
	for _, candidate := range candidates {
		candidate.plan.tickSchedule(now)
	}
}

func (p *planRegistry) runSchedules(ctx context.Context) {
	ticker := time.NewTicker(10 * time.Second)
	defer ticker.Stop()
	p.tickSchedules(time.Now())
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			p.tickSchedules(time.Now())
		}
	}
}
