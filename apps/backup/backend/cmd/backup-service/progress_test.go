//go:build linux

package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestCopyInputProgressIsBoundedAndFinalizationIndeterminate(t *testing.T) {
	now := time.Unix(100, 0)
	var updates []copyProgress
	input := &copyInput{
		reader: bytes.NewReader([]byte("12345")), total: 5, last: now,
		now:     func() time.Time { return now },
		publish: func(progress copyProgress) { updates = append(updates, progress) },
	}
	for i := 0; i < 5; i++ {
		now = now.Add(100 * time.Millisecond)
		if _, err := input.Read(make([]byte, 1)); err != nil {
			t.Fatal(err)
		}
	}
	_, _ = input.Read(make([]byte, 1))
	if len(updates) != 2 || updates[0] != (copyProgress{"sending", 3, 5}) ||
		updates[1] != (copyProgress{Phase: "finalizing"}) {
		t.Fatalf("unexpected updates: %+v", updates)
	}
}

func TestBackupCopyProgressClearsWhenJobEnds(t *testing.T) {
	for _, scenario := range []struct{ exit, status string }{
		{"echo '{\"message_type\":\"summary\",\"snapshot_id\":\"fixture\"}'", "succeeded"},
		{"exit 1", "failed"},
	} {
		t.Run(scenario.status, func(t *testing.T) {
			s := newFixture(t)
			if err := os.WriteFile(filepath.Join(s.root, "source"), []byte("fixture"), 0600); err != nil {
				t.Fatal(err)
			}
			// Read a pre-progress state and keep a deterministic pause between
			// exhausting stdin and receiving the repository result.
			if err := os.WriteFile(filepath.Join(s.data, "state.json"), []byte(`{"source":"source"}`), 0600); err != nil {
				t.Fatal(err)
			}
			if err := s.load(); err != nil {
				t.Fatal(err)
			}
			release := filepath.Join(s.data, "complete")
			engine := "#!/bin/sh\nif [ \"$6\" = init ]; then exit 0; fi\ncat >/dev/null\nwhile [ ! -f \"$HOME/complete\" ]; do sleep 0.01; done\n" + scenario.exit + "\n"
			s.engine = filepath.Join(s.data, "engine")
			if err := os.WriteFile(s.engine, []byte(engine), 0700); err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() { _ = os.WriteFile(release, nil, 0600) })
			handler := s.handler()
			poll := func(ready func(job, *copyProgress) bool) {
				t.Helper()
				deadline := time.Now().Add(5 * time.Second)
				for time.Now().Before(deadline) {
					response := serveBackup(handler, "GET", "/state", "")
					var current struct {
						Jobs         []job
						CopyProgress *copyProgress
					}
					if err := json.Unmarshal(response.Body.Bytes(), &current); err != nil {
						t.Fatal(err)
					}
					if len(current.Jobs) == 1 && ready(current.Jobs[0], current.CopyProgress) {
						return
					}
					time.Sleep(10 * time.Millisecond)
				}
				t.Fatal("expected progress transition did not occur")
			}
			if response := serveBackup(handler, "POST", "/backup", ""); response.Code != http.StatusNoContent {
				t.Fatalf("could not start backup: %s", response.Body)
			}
			poll(func(j job, p *copyProgress) bool {
				return j.Status == "running" && p != nil && p.Phase == "finalizing" && p.Total == 0
			})
			persisted, err := os.ReadFile(filepath.Join(s.data, "state.json"))
			if err != nil || bytes.Contains(persisted, []byte("copyProgress")) {
				t.Fatalf("transient progress was persisted: %s (%v)", persisted, err)
			}
			if err := os.WriteFile(release, nil, 0600); err != nil {
				t.Fatal(err)
			}
			poll(func(j job, p *copyProgress) bool {
				return j.Status == scenario.status && p == nil && (j.Snapshot != "") == (scenario.status == "succeeded")
			})
		})
	}
}
