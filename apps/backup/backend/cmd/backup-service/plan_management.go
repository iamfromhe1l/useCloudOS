//go:build linux

package main

import (
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"time"
)

func (s *service) managePlan(w http.ResponseWriter, r *http.Request, now time.Time) {
	var input struct {
		Name   *string `json:"name"`
		Paused *bool   `json:"paused"`
	}
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2048))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&input); err != nil || decoder.Decode(new(any)) != io.EOF ||
		input.Name == nil && input.Paused == nil {
		http.Error(w, "Invalid plan update.", http.StatusBadRequest)
		return
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	next := s.state
	if next.Source == "" {
		http.Error(w, "Save a backup plan first.", http.StatusConflict)
		return
	}
	if input.Name != nil {
		next.Name = strings.TrimSpace(*input.Name)
		if len(next.Name) > 120 {
			http.Error(w, "Plan name is too long.", http.StatusBadRequest)
			return
		}
	}
	changedSchedule := false
	if input.Paused != nil {
		if next.Schedule == nil {
			http.Error(w, "Choose a backup frequency before pausing or resuming.", http.StatusConflict)
			return
		}
		if next.Schedule.Paused != *input.Paused {
			schedule := *next.Schedule
			schedule.Paused = *input.Paused
			if !schedule.Paused {
				deadline, ok := scheduleFrom(now, cadenceDuration(schedule.Cadence))
				if !ok {
					http.Error(w, scheduleTimeError, http.StatusServiceUnavailable)
					return
				}
				schedule.Next = deadline
			}
			next.Schedule = &schedule
			changedSchedule = true
		}
	}
	if next.Name != s.state.Name || changedSchedule {
		if err := s.save(next); err != nil {
			if isCapacityError(err) {
				http.Error(w, errStagingSpace.Error(), http.StatusInsufficientStorage)
				return
			}
			http.Error(w, "Could not save the plan update.", http.StatusInternalServerError)
			return
		}
		if changedSchedule {
			s.scheduleError = ""
		}
	}
	w.WriteHeader(http.StatusNoContent)
}
