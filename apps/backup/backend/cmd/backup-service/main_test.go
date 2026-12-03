//go:build linux

package main

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func newFixture(t *testing.T) *service {
	t.Helper()
	return &service{data: t.TempDir(), root: t.TempDir(), lifetime: context.Background(), engine: os.Getenv("USECLOUD_TEST_RESTIC")}
}

func TestSourceBoundary(t *testing.T) {
	s := newFixture(t)
	secret := filepath.Join(t.TempDir(), "outside")
	if err := os.WriteFile(secret, []byte("private"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(secret, filepath.Join(s.root, "link")); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{secret, "../outside", "link", "."} {
		if file, err := s.openSource(name); err == nil {
			file.Close()
			t.Errorf("accepted unsafe source %q", name)
		}
	}
}

func TestBackupRecovery(t *testing.T) {
	s := newFixture(t)
	if s.engine == "" {
		t.Skip("set USECLOUD_TEST_RESTIC to a verified restic binary")
	}
	handler := s.handler()
	call := func(method, path, body string, status int) []byte {
		t.Helper()
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, httptest.NewRequest(method, path, bytes.NewBufferString(body)))
		if response.Code != status {
			t.Fatalf("%s %s returned %d: %s", method, path, response.Code, response.Body)
		}
		return response.Body.Bytes()
	}
	wait := func(expected string) job {
		t.Helper()
		deadline := time.Now().Add(20 * time.Second)
		for time.Now().Before(deadline) {
			var current state
			if err := json.Unmarshal(call("GET", "/state", "", 200), &current); err != nil {
				t.Fatal(err)
			}
			if len(current.Jobs) != 0 && current.Jobs[0].Status != "running" {
				if current.Jobs[0].Status != expected {
					t.Fatalf("operation ended with %s", current.Jobs[0].Status)
				}
				return current.Jobs[0]
			}
			time.Sleep(25 * time.Millisecond)
		}
		t.Fatal("operation timed out")
		return job{}
	}
	source := filepath.Join(s.root, "notes.txt")
	write := func(content string) {
		t.Helper()
		if err := os.WriteFile(source, []byte(content), 0600); err != nil {
			t.Fatal(err)
		}
	}
	write("original content")
	call("POST", "/plan", `{"source":"notes.txt"}`, http.StatusNoContent)
	call("POST", "/backup", "", http.StatusNoContent)
	first := wait("succeeded")
	write("changed content")
	call("POST", "/backup", "", http.StatusNoContent)
	second := wait("succeeded")
	if first.Snapshot == "" || second.Snapshot == "" || first.Snapshot == second.Snapshot {
		t.Fatal("expected two distinct restore points")
	}
	if err := os.Remove(source); err != nil {
		t.Fatal(err)
	}
	if got := call("GET", "/restore?snapshot="+first.Snapshot, "", 200); string(got) != "original content" {
		t.Fatalf("restored bytes differ: %q", got)
	}
	if _, err := os.Stat(source); !os.IsNotExist(err) {
		t.Fatal("download unexpectedly wrote to shared storage")
	}
	key := filepath.Join(t.TempDir(), "exported")
	if err := os.WriteFile(key, call("GET", "/recovery", "", 200), 0600); err != nil {
		t.Fatal(err)
	}
	command := s.command(context.Background(), "dump", second.Snapshot, "/protected-file")
	command.Args[5] = key
	if got, err := command.Output(); err != nil || string(got) != "changed content" {
		t.Fatalf("independent recovery failed: %v", err)
	}
	call("POST", "/check", "", http.StatusNoContent)
	wait("succeeded")
	write("after cancellation")
	call("POST", "/backup", "", http.StatusNoContent)
	call("POST", "/cancel", "", http.StatusNoContent)
	wait("cancelled")
	call("POST", "/backup", "", http.StatusNoContent)
	wait("succeeded")
}

func TestInterruptedJobIsReconciled(t *testing.T) {
	s := newFixture(t)
	if err := s.save(state{Source: "notes.txt", Jobs: []job{{Kind: "backup", Status: "running"}}}); err != nil {
		t.Fatal(err)
	}
	restarted := service{data: s.data}
	if err := restarted.load(); err != nil {
		t.Fatal(err)
	}
	if got := restarted.state.Jobs[0].Status; got != "interrupted" {
		t.Fatalf("restarted operation has status %q", got)
	}
	data, err := os.ReadFile(filepath.Join(s.data, "state.json"))
	if err != nil {
		t.Fatal(err)
	}
	var saved state
	if err := json.Unmarshal(data, &saved); err != nil || saved.Jobs[0].Status != "interrupted" {
		t.Fatalf("interruption not persisted: %v", err)
	}
}
