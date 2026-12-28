//go:build linux

package main

import (
	"encoding/json"
	"strings"
	"testing"
	"time"
)

func TestKitHistoryIsScopedAndReadOnly(t *testing.T) {
	s := newFixture(t)
	s.engine = "" // This export must work offline.
	id, other, digest := strings.Repeat("a", 64), strings.Repeat("b", 64), strings.Repeat("c", 64)
	backup := time.Date(2026, 1, 1, 10, 0, 0, 0, time.FixedZone("local", 3600))
	selected := job{Kind: "backup", Snapshot: id, Time: backup, Status: "succeeded", ContentSHA256: &digest}
	latest := selected
	latest.Snapshot = other
	latest.Time = backup.Add(time.Hour)
	good := trialAttempt{Snapshot: id, Time: backup.Add(time.Minute), Status: "succeeded", Result: &trialRestoreResult{Bytes: 123, ContentVerified: true}}
	unrelated := good
	unrelated.Snapshot = other
	s.state = state{Source: "private-source", Name: "private-name", MediaID: "private-drive", Jobs: []job{{Kind: "backup", Status: "failed", Error: "private-error"}, selected}, Trials: []trialAttempt{unrelated}}
	h := s.handler()
	export := func(want ...string) string {
		t.Helper()
		before, _ := json.Marshal(s.state)
		res := serveBackup(h, "GET", "/recovery-kit?snapshot="+id, "")
		after, _ := json.Marshal(s.state)
		if res.Code != 200 || res.Header().Get("Cache-Control") != "no-store" || string(before) != string(after) {
			t.Fatal("expected a read-only uncached export", res.Code)
		}
		text := res.Body.String()
		for _, term := range append(want, "Snapshot: "+id, "2026-01-01T09:00:00Z", "Saved history at export", "does not read the repository", "- [ ] Confirm that a complete", "- [ ] Test recovery") {
			if !strings.Contains(text, term) {
				t.Errorf("missing %q", term)
			}
		}
		for _, term := range []string{other, digest, "private-", "- [x]", s.data, s.root} {
			if strings.Contains(text, term) {
				t.Errorf("unexpected metadata or completed checklist item")
			}
		}
		return text
	}
	initial := export("Latest successful backup recorded", "No trial was recorded for this version")
	if strings.Contains(initial, "matched the snapshot-time") {
		t.Fatal("borrowed evidence from another version")
	}
	s.state.Jobs = []job{latest, selected}
	s.state.Trials = []trialAttempt{unrelated, good}
	historic := export("An older successful backup", "matched the snapshot-time SHA-256", "Trial started (UTC): 2026-01-01T09:01:00Z")
	if strings.Contains(historic, "Latest successful backup recorded") {
		t.Fatal("older version presented as latest")
	}
	_, original, ok := strings.Cut(initial, "## Before recovery")
	if !ok || !strings.HasSuffix(historic, original) {
		t.Fatal("evidence changed recovery instructions")
	}
	s.state.Trials = []trialAttempt{{Snapshot: id, Status: "failed", Time: backup.Add(2 * time.Minute)}, good}
	if strings.Contains(export("Failed. Resolve"), "matched the snapshot-time") {
		t.Fatal("superseded trial resurrected")
	}
}

func TestKitTrialEvidence(t *testing.T) {
	now := time.Unix(300, 0)
	digest := strings.Repeat("d", 64)
	invalid := strings.Repeat("z", 64)
	folder := &trialRestoreResult{Bytes: 2048, Folder: true, Files: 1, ContentVerified: true}
	for _, tc := range []struct {
		name, status string
		result       *trialRestoreResult
		hash         *string
		started      time.Time
		want         string
	}{
		{"folder", "succeeded", folder, &digest, now, "matched the snapshot-time"},
		{"legacy", "succeeded", &trialRestoreResult{Bytes: 1024, Folder: true}, nil, now, "Readability only"},
		{"no baseline", "succeeded", folder, nil, now, "unconfirmed"},
		{"bad digest", "succeeded", folder, &invalid, now, "unconfirmed"},
		{"absent result", "succeeded", nil, &digest, now, "unconfirmed"},
		{"wrong kind", "succeeded", &trialRestoreResult{ContentVerified: true}, &digest, now, "unconfirmed"},
		{"missing headers", "succeeded", &trialRestoreResult{Folder: true, Bytes: 1024, Files: 1, ContentVerified: true}, &digest, now, "unconfirmed"},
		{"bad counts", "succeeded", &trialRestoreResult{Folder: true, Bytes: 1024, Files: -1}, &digest, now, "unconfirmed"},
		{"unknown", "other", folder, &digest, now, "unconfirmed"},
		{"missing date", "succeeded", folder, &digest, time.Time{}, "unconfirmed"},
		{"future", "succeeded", folder, &digest, now.Add(time.Second), "unconfirmed"},
		{"before backup", "succeeded", folder, &digest, time.Unix(1, 0), "unconfirmed"},
		{"running", "running", folder, &digest, now, "Recorded as running"},
		{"interrupted", "interrupted", folder, &digest, now, "Interrupted"},
		{"failed", "failed", folder, &digest, now, "Failed"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			point := job{Kind: "backup", Status: "succeeded", Snapshot: "point", Time: time.Unix(20, 0), ContentSHA256: tc.hash}
			plan := state{SourceKind: directorySource, Jobs: []job{point}}
			attempt := trialAttempt{Snapshot: "point", Status: tc.status, Result: tc.result, Time: tc.started}
			got := kitTrial(plan.trialProjection(now)(attempt), point, now)
			if !strings.Contains(got, tc.want) {
				t.Fatal(got)
			}
		})
	}
}
