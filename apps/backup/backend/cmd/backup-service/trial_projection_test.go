//go:build linux

package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestTrialEvidenceHTTP(t *testing.T) {
	saved := time.Date(2025, 1, 1, 12, 0, 0, 0, time.UTC)
	id, digest := strings.Repeat("a", 64), strings.Repeat("d", 64)
	point := job{Kind: "backup", Status: "succeeded", Time: saved, Snapshot: id, ContentSHA256: &digest}
	type edit func(*state)
	for _, tc := range []struct {
		name      string
		edit      edit
		confirmed bool
		kit       string
	}{
		{"verified", func(*state) {}, true, "matched the snapshot-time"},
		{"readable", func(p *state) { p.Jobs[0].ContentSHA256 = nil; p.Trials[0].Result.ContentVerified = false }, true, "Readability only"},
		{"rollback", func(p *state) { p.Trials[0].Time = saved.Add(-time.Minute) }, false, "Result unconfirmed"},
		{"zero", func(p *state) { p.Trials[0].Time = time.Time{} }, false, "Result unconfirmed"},
		{"future", func(p *state) { p.Trials[0].Time = time.Date(9999, 1, 1, 0, 0, 0, 0, time.UTC) }, false, "Result unconfirmed"},
		{"kind", func(p *state) { p.SourceKind = directorySource }, false, "Result unconfirmed"},
		{"ambiguous", func(p *state) { p.Jobs = append(p.Jobs, point) }, false, "Result unconfirmed"},
		{"impossible tar", func(p *state) {
			p.SourceKind = directorySource
			p.Trials[0].Result = &trialRestoreResult{Bytes: 1024, Folder: true, Files: 1}
		}, false, "Result unconfirmed"},
		{"size", func(p *state) { p.Trials[0].Result.Bytes = maxSource + 1 }, false, "Result unconfirmed"},
		{"digest", func(p *state) { p.Jobs[0].ContentSHA256 = nil }, false, "Result unconfirmed"},
		{"absent", func(p *state) { p.Trials = nil }, false, "No trial was recorded"},
		{"other point", func(p *state) { p.Trials[0].Snapshot = strings.Repeat("b", 64) }, false, "No trial was recorded"},
		{"failed", func(p *state) { p.Trials[0].Status = "failed"; p.Trials[0].Result = nil }, false, "Failed. Resolve"},
		{"newer backup", func(p *state) { other := point; other.Snapshot = strings.Repeat("b", 64); p.Jobs = []job{other, point} }, true, "An older successful backup"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			s := newFixture(t)
			s.state = state{Source: "notes", SourceKind: "file", Jobs: []job{point}, Trials: []trialAttempt{{Snapshot: id, Time: saved.Add(time.Minute), Status: "succeeded", Result: &trialRestoreResult{Bytes: 12, ContentVerified: true}}}}
			tc.edit(&s.state)
			before, _ := json.Marshal(s.state)
			h := (&planRegistry{legacy: s}).handler()
			var summary struct{ Plans []planSummary }
			var current state
			for route, target := range map[string]any{"/state?plans=1": &summary, "/state?plan=default": &current} {
				r := serveBackup(h, "GET", route, "")
				if r.Code != 200 || strings.Contains(r.Body.String(), digest) || json.Unmarshal(r.Body.Bytes(), target) != nil {
					t.Fatal(route)
				}
			}
			kit := serveBackup(h, "GET", "/recovery-kit?snapshot="+id, "")
			if kit.Code != 200 || !strings.Contains(kit.Body.String(), tc.kit) {
				t.Fatalf("missing %s", tc.kit)
			}
			after, _ := json.Marshal(s.state)
			if string(before) != string(after) || len(summary.Plans) != 1 || len(current.Trials) != len(s.state.Trials) {
				t.Fatal("history changed")
			}
			if len(current.Trials) == 0 {
				if summary.Plans[0].LatestTrial != nil {
					t.Fatal("invented trial")
				}
				return
			}
			want := s.state.Trials[0]
			for _, a := range []*trialAttempt{summary.Plans[0].LatestTrial, &current.Trials[0]} {
				if a == nil || a.Status != want.Status || a.Snapshot != want.Snapshot || !a.Time.Equal(want.Time) || (a.Result != nil) != tc.confirmed || tc.confirmed && *a.Result != *want.Result {
					t.Errorf("inconsistent projected attempt: %+v", a)
				}
			}
		})
	}
}

// A real successful fixture read must not bypass the history projection on
// the immediate trial response, even if the browser never polls again.
func TestTrialClockRollbackAcrossReload(t *testing.T) {
	s := newFixture(t)
	s.engine = filepath.Join(s.data, "fixture")
	if err := os.WriteFile(s.engine, []byte(contentFixture), 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(s.data, "payload"), []byte("abc"), 0600); err != nil {
		t.Fatal(err)
	}
	id := strings.Repeat("a", 64)
	point := job{Kind: "backup", Status: "succeeded", Time: time.Date(9999, 1, 1, 0, 0, 0, 0, time.UTC), Snapshot: id}
	if err := s.save(state{Source: "fixture", Jobs: []job{point}}); err != nil {
		t.Fatal(err)
	}
	h := s.handler()
	for _, method := range []string{"GET", "POST"} {
		r := serveBackup(h, method, "/restore?trial=1&snapshot="+id, "")
		if r.Code != 503 || !strings.Contains(r.Body.String(), "trial evidence") {
			t.Fatalf("%s: %d %s", method, r.Code, r.Body)
		}
	}
	reopened := newServiceFrom(s)
	if err := reopened.load(); err != nil {
		t.Fatal(err)
	}
	if len(reopened.state.Trials) != 1 || reopened.state.Trials[0].Result == nil || reopened.state.Trials[0].Result.Bytes != 3 {
		t.Fatal("lost actual read")
	}
	r := serveBackup(reopened.handler(), "GET", "/state", "")
	var got state
	if r.Code != 200 || json.Unmarshal(r.Body.Bytes(), &got) != nil || len(got.Trials) != 1 || got.Trials[0].Result != nil {
		t.Fatal("unsupported result exposed after reload")
	}
}
