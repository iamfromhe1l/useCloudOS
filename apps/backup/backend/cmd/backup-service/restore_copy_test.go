//go:build linux

package main

import (
	"crypto/sha256"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestVerifiedCopySource(t *testing.T) {
	s := newFixture(t)
	s.engine = filepath.Join(s.data, "fixture")
	write := func(name, text string) {
		t.Helper()
		if err := os.WriteFile(name, []byte(text), 0700); err != nil {
			t.Fatal(err)
		}
	}
	write(s.engine, contentFixture)
	source := filepath.Join(s.root, "report")
	write(source, "then")
	plans, err := loadPlans(s)
	if err != nil {
		t.Fatal(err)
	}
	h := plans.handler()
	plan := createTestPlan(t, h, `{"source":"report","sourceKind":"file"}`)
	id := waitForSnapshot(t, h, plan)
	write(source, "now")
	url := "/restore?copy=1&source=report&plan=" + plan + "&snapshot=" + id
	read := func(target string, code int) {
		t.Helper()
		res := serveBackup(h, "GET", target, "")
		checksum := res.Header().Get("X-Usecloud-Copy-SHA256")
		if res.Code != code || code != 200 && checksum != "" {
			t.Fatalf("got %d wanted %d", res.Code, code)
		}
		if code == 200 && (res.Body.String() != "then" || checksum != fmt.Sprintf("%x", sha256.Sum256([]byte("usecloud-copy-v1\x00then")))) {
			t.Fatal("wrong historical payload")
		}
	}
	read(url, 200)
	read(url+"&plan="+plan, 400)
	read(url+"&file=report", 400)
	read(strings.Replace(url, "report", "other", 1), 409)
	read(url+"missing", 404)
	selected := plans.plans[plan]
	payload := filepath.Join(selected.data, "payload")
	write(payload, "oops")
	read(url, 422)
	if err := os.Truncate(payload, copyLimit+1); err != nil {
		t.Fatal(err)
	}
	read(url, 413)
	write(payload, "then")
	selected.mu.Lock()
	selected.state.Jobs[0].ContentSHA256 = nil
	selected.mu.Unlock()
	read(url, 409)
	if strings.Contains(serveBackup(h, "GET", "/state?plan="+plan, "").Body.String(), "copySnapshots") {
		t.Fatal("legacy copy offered")
	}
	if now, err := os.ReadFile(source); err != nil || string(now) != "now" {
		t.Fatal("source changed")
	}
}
