//go:build linux

package main

import (
	"encoding/json"
	"io"
	"net/http"
	"time"
)

const maxKeepLast = 1000

type retentionPoint struct {
	Snapshot string    `json:"snapshot"`
	Time     time.Time `json:"time"`
	Keep     bool      `json:"keep"`
}

func previewRetention(jobs []job, keepLast int) []retentionPoint {
	points := make([]retentionPoint, 0)
	seen := make(map[string]bool)
	// Successful jobs are recorded newest first. Use that order even if
	// the host clock changed, and count each restore point only once.
	for _, j := range jobs {
		if j.Kind != "backup" || j.Status != "succeeded" || j.Snapshot == "" || seen[j.Snapshot] {
			continue
		}
		seen[j.Snapshot] = true
		points = append(points, retentionPoint{
			Snapshot: j.Snapshot, Time: j.Time, Keep: keepLast == 0 || len(points) < keepLast,
		})
	}
	return points
}

func (s *service) configureRetention(w http.ResponseWriter, r *http.Request) {
	var input struct {
		KeepLast *int `json:"keepLast"`
	}
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2048))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&input); err != nil || input.KeepLast == nil ||
		*input.KeepLast < 0 || *input.KeepLast > maxKeepLast || decoder.Decode(new(any)) != io.EOF {
		http.Error(w, "Choose Keep all or enter a whole number from 1 to 1000.", http.StatusBadRequest)
		return
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	if s.state.Source == "" {
		http.Error(w, "Save a backup plan first.", http.StatusConflict)
		return
	}
	if *input.KeepLast != s.state.KeepLast {
		next := s.state
		next.KeepLast = *input.KeepLast
		if err := s.save(next); err != nil {
			if isCapacityError(err) {
				http.Error(w, errStagingSpace.Error(), http.StatusInsufficientStorage)
				return
			}
			http.Error(w, "Could not save retention settings.", http.StatusInternalServerError)
			return
		}
		s.retentionEpoch = ""
	}
	w.WriteHeader(http.StatusNoContent)
}
