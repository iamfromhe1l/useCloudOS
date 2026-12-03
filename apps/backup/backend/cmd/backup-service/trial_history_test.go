//go:build linux

package main

import (
	"context"
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestTrialHistoryPersistsByPlanAndSnapshot(t *testing.T) {
	s := newFixture(t)
	if s.engine == "" {
		t.Skip("set USECLOUD_TEST_RESTIC to a verified Restic binary")
	}
	source := filepath.Join(s.root, "notes.txt")
	if err := os.WriteFile(source, []byte("older"), 0600); err != nil {
		t.Fatal(err)
	}
	registry, err := loadPlans(s)
	if err != nil {
		t.Fatal(err)
	}
	handler := registry.handler()
	first := createTestPlan(t, handler, `{"name":"First","source":"notes.txt"}`)
	second := createTestPlan(t, handler, `{"name":"Second","source":"notes.txt"}`)
	older := waitForSnapshot(t, handler, first)
	route := "/restore?trial=1&snapshot=" + older + "&plan="
	if got := serveBackup(handler, "POST", route+second, "{}"); got.Code != http.StatusNotFound {
		t.Fatalf("cross-plan check: %d", got.Code)
	}
	for i := 0; i < 2; i++ {
		if got := serveBackup(handler, "POST", route+first, "{}"); got.Code != http.StatusOK {
			t.Fatalf("trial: %d %s", got.Code, got.Body)
		}
	}
	if err := os.WriteFile(source, []byte("newer"), 0600); err != nil {
		t.Fatal(err)
	}
	newer := waitForSnapshot(t, handler, first)
	if err := registry.plans[first].saveTrial(trialAttempt{Snapshot: newer, Status: "running", Time: time.Now()}); err != nil {
		t.Fatal(err)
	}

	restarted, err := loadPlans(newServiceFrom(s))
	if err != nil {
		t.Fatal(err)
	}
	handler = restarted.handler()
	read := func(plan string) state {
		t.Helper()
		res := serveBackup(handler, "GET", "/state?plan="+plan, "")
		var current state
		if err := json.Unmarshal(res.Body.Bytes(), &current); res.Code != http.StatusOK || err != nil {
			t.Fatalf("read plan: %d %s", res.Code, res.Body)
		}
		return current
	}
	results := read(first).Trials
	if len(results) != 2 || results[0].Status != "interrupted" || results[0].Snapshot != newer ||
		results[1].Status != "succeeded" || results[1].Snapshot != older || results[1].Result.Bytes != 5 ||
		len(read(second).Trials) != 0 {
		t.Fatalf("unexpected trial history after restart: %+v", results)
	}
	var summary struct{ Plans []planSummary }
	response := serveBackup(handler, "GET", "/state?plans=1", "")
	if err := json.Unmarshal(response.Body.Bytes(), &summary); err != nil || len(summary.Plans) != 2 ||
		summary.Plans[0].LatestTrial.Status != "interrupted" || summary.Plans[0].LatestBackup.Snapshot != newer ||
		summary.Plans[1].LatestTrial != nil {
		t.Fatalf("summary: %s (%v)", response.Body, err)
	}
	if err := os.Rename(filepath.Join(restarted.plans[first].data, "repository"), filepath.Join(restarted.plans[first].data, "unavailable")); err != nil {
		t.Fatal(err)
	}
	if got := serveBackup(handler, "POST", route+first, "{}"); got.Code < 400 {
		t.Fatalf("missing repository unexpectedly passed: %d", got.Code)
	}
	if attempt := read(first).Trials[0]; attempt.Status != "failed" || attempt.Result != nil {
		t.Fatalf("failed attempt: %+v", attempt)
	}
}

func TestCancelledTrialBecomesInterrupted(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if got := completedTrial(ctx, trialAttempt{}, nil, ctx.Err()); got.Status != "interrupted" {
		t.Fatalf("cancelled trial: %+v", got)
	}
}
