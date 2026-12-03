//go:build linux

package main

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"time"
)

const maxSnapshotListBytes = 16 << 20

// retentionRevision must be called while holding s.mu.
func (s *service) retentionRevision(points []retentionPoint) string {
	if s.retentionEpoch == "" {
		s.retentionEpoch = rand.Text()
	}
	hash := sha256.New()
	_, _ = io.WriteString(hash, s.retentionEpoch)
	current := s.state
	// The preview includes only strings, booleans and already persisted times.
	encoder := json.NewEncoder(hash)
	_ = encoder.Encode(points)
	if len(current.Jobs) > 0 {
		_ = encoder.Encode(current.Jobs[0].Time)
		_ = encoder.Encode(current.Jobs[0].Status)
	}
	return hex.EncodeToString(hash.Sum(nil))
}

func (s *service) validateRetention(w http.ResponseWriter, r *http.Request) {
	if !s.limits.repository.acquire() {
		http.Error(w, "Wait for the current repository operation to finish.", http.StatusConflict)
		return
	}
	defer s.limits.repository.release()

	s.mu.Lock()
	points := previewRetention(s.state.Jobs, s.state.KeepLast)
	revision := s.retentionRevision(points)
	mediaID := s.state.MediaID
	s.mu.Unlock()
	if len(points) == 0 {
		http.Error(w, "There are no restore points to validate.", http.StatusConflict)
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 35*time.Second)
	defer cancel()
	media, err := s.openRepository(mediaID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusServiceUnavailable)
		return
	}
	if media != nil {
		defer media.Close()
	}

	// Skip Restic lock creation so this inspection does not write to the
	// repository. The shared application slot excludes our own writes.
	cmd := s.command(ctx, media, "snapshots", "--json", "--no-lock")
	diagnostics := &snapshotListDiagnostics{}
	cmd.Stderr = diagnostics
	stdout, err := cmd.StdoutPipe()
	if err != nil || cmd.Start() != nil {
		http.Error(w, "Could not start repository validation.", http.StatusServiceUnavailable)
		return
	}
	data, readErr := io.ReadAll(io.LimitReader(stdout, maxSnapshotListBytes+1))
	if readErr != nil || len(data) > maxSnapshotListBytes {
		_ = cmd.Process.Kill()
	}
	waitErr := cmd.Wait()
	if ctx.Err() == context.DeadlineExceeded {
		http.Error(w, "Repository validation timed out. Try again.", http.StatusGatewayTimeout)
		return
	}
	if len(data) > maxSnapshotListBytes {
		http.Error(w, "Repository snapshot list is too large to validate.", http.StatusUnprocessableEntity)
		return
	}
	var snapshots []struct {
		ID string `json:"id"`
	}
	if readErr != nil || waitErr != nil || diagnostics.written || json.Unmarshal(data, &snapshots) != nil {
		http.Error(w, "Repository unavailable. Check the backup destination and try again.", http.StatusServiceUnavailable)
		return
	}
	// Restic may encode an empty snapshot listing as null.
	present := make(map[string]bool, len(snapshots))
	for _, snapshot := range snapshots {
		if len(snapshot.ID) != 64 {
			http.Error(w, "Repository returned an invalid snapshot list.", http.StatusServiceUnavailable)
			return
		}
		if _, err := hex.DecodeString(snapshot.ID); err != nil {
			http.Error(w, "Repository returned an invalid snapshot list.", http.StatusServiceUnavailable)
			return
		}
		present[snapshot.ID] = true
	}
	missing := make([]string, 0)
	for _, point := range points {
		if !present[point.Snapshot] {
			missing = append(missing, point.Snapshot)
		}
	}

	s.mu.Lock()
	current := s.retentionRevision(previewRetention(s.state.Jobs, s.state.KeepLast))
	s.mu.Unlock()
	if current != revision {
		http.Error(w, "The retention preview changed. Validate it again.", http.StatusConflict)
		return
	}
	writeJSON(w, http.StatusOK, struct {
		Revision string   `json:"revision"`
		Missing  []string `json:"missing"`
	}{revision, missing})
}

type snapshotListDiagnostics struct{ written bool }

func (d *snapshotListDiagnostics) Write(data []byte) (int, error) {
	d.written = d.written || len(data) > 0
	return len(data), nil
}
