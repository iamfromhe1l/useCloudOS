//go:build linux

package main

import (
	"encoding/json"
	"strings"
	"testing"
	"time"
)

func TestProtectionOverview(t *testing.T) {
	now := time.Now().UTC().Add(-time.Hour)
	point := job{Kind: "backup", Status: "succeeded", Snapshot: "new", Time: now, ContentSHA256: new("private")}
	legacy := &service{state: state{
		Source:      "docs",
		Destination: "media",
		Schedule:    &backupSchedule{Cadence: "daily", Next: now.Add(time.Hour * 24)},
		Jobs: []job{
			{Kind: "backup", Scheduled: true, Status: "skipped", Time: now.Add(3 * time.Minute)},
			{Kind: "backup", Status: "failed", Time: now.Add(2 * time.Minute), Error: errMediaUnavailable.Error()},
			point,
		},
		Trials: []trialAttempt{
			{Snapshot: "old", Status: "failed", Time: now.Add(time.Minute)},
			{Snapshot: "new", Status: "succeeded", Time: now, Result: &trialRestoreResult{}},
		},
	}}
	registry := &planRegistry{legacy: legacy}
	read := func() *protectionSummary {
		r := serveBackup(registry.handler(), "GET", "/state?plans=1", "")
		var data struct{ Plans []planSummary }
		if r.Code != 200 || strings.Contains(r.Body.String(), "private") || json.Unmarshal(r.Body.Bytes(), &data) != nil || len(data.Plans) != 1 || data.Plans[0].Protection == nil {
			t.Fatal(r.Code)
		}
		return data.Plans[0].Protection
	}
	p := read()
	if p.SnapshotTrial == nil || p.SnapshotTrial.Result == nil || p.SnapshotTrial.Snapshot != "new" || p.SkippedAt == nil || !p.DriveUnconfigured || p.DriveFailureAt == nil || !p.LastBackupFailed {
		t.Fatal(p)
	}
	legacy.state.Schedule.Paused = true
	legacy.state.Trials[1].Time = now.Add(-time.Minute)
	if p = read(); p.SkippedAt != nil || p.SnapshotTrial.Result != nil {
		t.Fatal(p)
	}
	legacy.state.Schedule = nil
	if read().SkippedAt != nil {
		t.Fatal("manual")
	}
	legacy.state.Jobs = append([]job{{Kind: "backup", Status: "succeeded", Snapshot: "newer", Time: now}}, legacy.state.Jobs...)
	if p = read(); p.SnapshotTrial != nil || p.DriveFailureAt != nil || p.LastBackupFailed {
		t.Fatal(p)
	}

	legacy.state.Jobs = nil
	legacy.scheduleError = scheduleTimeError
	if p = read(); !p.ScheduleUnknown || p.SnapshotTrial != nil {
		t.Fatal(p)
	}
}
