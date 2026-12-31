//go:build linux

package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func subsetFixture(t *testing.T, script string) (*service, http.Handler) {
	t.Helper()
	s := newFixture(t)
	s.engine = filepath.Join(s.data, "fake")
	if err := os.WriteFile(s.engine, []byte("#!/bin/sh\nprintf '%s\\n' \"$@\" >> \"$HOME/args\"\n"+script+"\n"), 0700); err != nil {
		t.Fatal(err)
	}
	if err := s.save(state{Source: "fixture", Jobs: []job{{Kind: "check", Status: "failed"}, {Kind: "backup", Status: "succeeded", Snapshot: "example"}}}); err != nil {
		t.Fatal(err)
	}
	plans, err := loadPlans(s)
	if err != nil {
		t.Fatal(err)
	}
	return s, plans.handler()
}

func subsetPost(h http.Handler, q, body, grant string) int {
	req := httptest.NewRequest("POST", "/check-subset?"+q, strings.NewReader(body))
	req.Header.Set("X-Usecloud-User", "owner")
	req.Header.Set("X-Usecloud-Permissions", grant)
	w := httptest.NewRecorder()
	h.ServeHTTP(w, req)
	return w.Code
}
func subsetDone(t *testing.T, s *service) job {
	t.Helper()
	deadline := time.Now().Add(4 * time.Second)
	for time.Now().Before(deadline) {
		s.mu.Lock()
		j, done := s.state.Jobs[0], s.cancel == nil
		s.mu.Unlock()
		if done {
			return j
		}
		time.Sleep(time.Millisecond)
	}
	t.Fatal("job did not finish")
	return job{}
}
func TestSubsetGroups(t *testing.T) {
	s, h := subsetFixture(t, "exit 0")
	var want strings.Builder
	for n := 1; n <= 8; n++ {
		if code := subsetPost(h, fmt.Sprintf("part=%d&plan=default", n), "", "background.run"); code != 204 {
			t.Fatal(code)
		}
		j := subsetDone(t, s)
		if j.Part != n || j.Kind != subsetKind || j.Status != "succeeded" || j.Time.IsZero() || j.Scheduled || j.Snapshot != "" || j.ContentSHA256 != nil {
			t.Fatal(j)
		}
		fmt.Fprintf(&want, "--no-cache\n--repo\n%s/repository\n--password-file\n%s/recovery\ncheck\n--read-data-subset=%d/8\n", s.data, s.data, n)
	}
	raw, err := os.ReadFile(filepath.Join(s.data, "args"))
	if err != nil || string(raw) != want.String() {
		t.Fatalf("unexpected arguments %v", err)
	}
	plans, err := loadPlans(newServiceFrom(s))
	if err != nil {
		t.Fatal(err)
	}
	var result struct {
		Jobs            []job
		LatestOperation operationSummary
	}
	res := serveBackup(plans.handler(), "GET", "/state?plan=default", "")
	if json.Unmarshal(res.Body.Bytes(), &result) != nil || len(result.Jobs) != 10 || result.Jobs[8].Kind != "check" || result.Jobs[8].Status != "failed" || result.Jobs[9].Snapshot != "example" || result.LatestOperation.Kind != subsetKind || result.LatestOperation.Part != 8 {
		t.Fatal(result)
	}
}
func TestSubsetInvalid(t *testing.T) {
	s, h := subsetFixture(t, "exit 0")
	for _, q := range []string{"", "part=1", "plan=default", "plan=&part=1", "plan=missing&part=1", "part=1&plan=default&part=2", "plan=default&part=2&retention=1", "plan=default&part=1&plan=default", "plan=default&part=0", "plan=default&part=9", "plan=default&part=01", "plan=default&part=2/8", "plan=default&part=%31", "plan=default&part=--read-data", "plan=default&part=1;test"} {
		if c := subsetPost(h, q, "", "background.run"); c != 400 && c != 404 {
			t.Fatal(q, c)
		}
	}
	const q = "plan=default&part=1"
	if subsetPost(h, q, "{}", "background.run") != 400 || subsetPost(h, q, "", "storage.shared.read") != 403 || serveBackup(h, "GET", "/check-subset?"+q, "").Code != 405 || len(s.state.Jobs) != 2 {
		t.Fatal("unexpected acceptance")
	}
	if _, err := os.Stat(filepath.Join(s.data, "args")); !os.IsNotExist(err) {
		t.Fatal("ran command")
	}
}
func TestSubsetSlotAndCancel(t *testing.T) {
	s, h := subsetFixture(t, "exec sleep 30")
	const q = "plan=default&part=4"
	if subsetPost(h, q, "", "background.run") != 204 || subsetPost(h, q, "", "background.run") != 409 || serveBackup(h, "POST", "/check?plan=default", "").Code != 409 {
		t.Fatal("slot")
	}
	if serveBackup(h, "POST", "/cancel?plan=default", "").Code != 204 || subsetDone(t, s).Status != "cancelled" {
		t.Fatal("cancel")
	}
	s.mu.Lock()
	err := s.startOperation(subsetKind, time.Now(), nil, 6, time.Millisecond)
	s.mu.Unlock()
	if err != nil || subsetDone(t, s).Error != "Partial check timed out." {
		t.Fatal(err)
	}
}
func TestSubsetFailureAndRestart(t *testing.T) {
	s, h := subsetFixture(t, "echo private >&2; exit 1")
	if subsetPost(h, "plan=default&part=3", "", "background.run") != 204 {
		t.Fatal("start")
	}
	if j := subsetDone(t, s); j.Status != "failed" || strings.Contains(j.Error, "private") {
		t.Fatal(j)
	}
	next := s.state
	next.Jobs[0].Status = "running"
	if err := s.save(next); err != nil {
		t.Fatal(err)
	}
	restarted := newServiceFrom(s)
	if err := restarted.load(); err != nil {
		t.Fatal(err)
	}
	if j := restarted.state.Jobs[0]; j.Part != 3 || j.Kind != subsetKind || j.Status != "interrupted" {
		t.Fatal(j)
	}
}

func TestSubsetSelectedPlanAndFullCheck(t *testing.T) {
	s, h := subsetFixture(t, "exit 0")
	if err := os.WriteFile(filepath.Join(s.root, "fixture"), []byte("test"), 0600); err != nil {
		t.Fatal(err)
	}
	id := createTestPlan(t, h, `{"name":"Second","source":"fixture"}`)
	if subsetPost(h, "plan="+id+"&part=7", "", "background.run") != 204 {
		t.Fatal("not started")
	}
	deadline := time.Now().Add(3 * time.Second)
	for {
		var result state
		res := serveBackup(h, "GET", "/state?plan="+id, "")
		if json.Unmarshal(res.Body.Bytes(), &result) != nil || len(result.Jobs) != 1 || result.Jobs[0].Part != 7 {
			t.Fatal("wrong plan result")
		}
		if result.Jobs[0].Status == "succeeded" {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal(result)
		}
		time.Sleep(time.Millisecond)
	}
	if len(s.state.Jobs) != 2 {
		t.Fatal("other plan changed")
	}
	if serveBackup(h, "POST", "/check?plan=default", "").Code != 204 || subsetDone(t, s).Kind != "check" {
		t.Fatal("full check")
	}
	raw, e := os.ReadFile(filepath.Join(s.data, "args"))
	if e != nil || !strings.HasSuffix(string(raw), "\ncheck\n--read-data\n") || strings.Contains(string(raw), "--read-data-subset=") {
		t.Fatal("full check arguments")
	}
}

func TestSubsetReceiptsSurviveReopen(t *testing.T) {
	for _, tc := range []struct{ status, script string }{
		{"succeeded", "exit 0"}, {"failed", "exit 1"}, {"cancelled", "exec sleep 30"},
		{"timeout", "exec sleep 30"}, {"interrupted", "exit 0"},
	} {
		t.Run(tc.status, func(t *testing.T) {
			s, h := subsetFixture(t, tc.script)
			at := time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC)
			id, digest := strings.Repeat("a", 64), strings.Repeat("b", 64)
			previous := state{Source: "fixture", SourceKind: "file", Jobs: []job{
				{Kind: "check", Status: "succeeded", Time: at.Add(time.Minute)},
				{Kind: "backup", Status: "succeeded", Time: at, Snapshot: id, ContentSHA256: &digest},
			}, Trials: []trialAttempt{{Snapshot: id, Status: "succeeded", Time: at.Add(2 * time.Minute), Result: &trialRestoreResult{Bytes: 12, ContentVerified: true}}}}
			if err := s.save(previous); err != nil {
				t.Fatal(err)
			}
			want, err := json.Marshal(previous)
			if err != nil {
				t.Fatal(err)
			}
			status := tc.status
			switch status {
			case "interrupted":
				next := previous
				next.Jobs = append([]job{{Kind: subsetKind, Part: 5, Status: "running", Time: at.Add(3 * time.Minute)}}, previous.Jobs...)
				if err := s.save(next); err != nil {
					t.Fatal(err)
				}
			case "timeout":
				s.mu.Lock()
				err := s.startOperation(subsetKind, time.Now().UTC(), nil, 5, time.Millisecond)
				s.mu.Unlock()
				if err != nil || subsetDone(t, s).Error != "Partial check timed out." {
					t.Fatal("deadline", err)
				}
				status = "failed"
			default:
				if code := subsetPost(h, "plan=default&part=5", "", "background.run"); code != 204 {
					t.Fatal(code)
				}
				if status == "cancelled" && serveBackup(h, "POST", "/cancel?plan=default", "").Code != 204 {
					t.Fatal("cancel")
				}
				if j := subsetDone(t, s); j.Status != status {
					t.Fatal(j)
				}
			}
			reopened := newServiceFrom(s)
			plans, err := loadPlans(reopened)
			if err != nil {
				t.Fatal(err)
			}
			got := reopened.state
			if len(got.Jobs) != 3 {
				t.Fatal("unexpected job count")
			}
			j := got.Jobs[0]
			if j.Status != status || j.Kind != subsetKind || j.Part != 5 || j.Time.IsZero() || j.Scheduled || j.Snapshot != "" || j.ContentSHA256 != nil {
				t.Fatal(j)
			}
			got.Jobs = got.Jobs[1:]
			raw, err := json.Marshal(got)
			if err != nil || string(raw) != string(want) {
				t.Fatal("prior evidence changed")
			}
			res := serveBackup(plans.handler(), "GET", "/state?plan=default", "")
			var view struct {
				LatestOperation operationSummary
				Trials          []trialAttempt
				Jobs            []job
			}
			if res.Code != 200 || json.Unmarshal(res.Body.Bytes(), &view) != nil || len(view.Jobs) != 3 || view.Jobs[1] != previous.Jobs[0] || len(view.Trials) != 1 || view.Trials[0].Result == nil || !view.Trials[0].Result.ContentVerified {
				t.Fatal("missing full or trial evidence")
			}
			op := view.LatestOperation
			if op.Kind != subsetKind || op.Part != 5 || op.Status != status || op.StartedAt == nil || !op.StartedAt.Equal(j.Time) {
				t.Fatal(op)
			}
		})
	}
}
