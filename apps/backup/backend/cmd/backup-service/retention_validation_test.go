//go:build linux

package main

import (
	"context"
	"encoding/json"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

func TestRetentionValidationReadsRealRepository(t *testing.T) {
	s := newFixture(t)
	if s.engine == "" {
		t.Skip("set USECLOUD_TEST_RESTIC to a verified Restic binary")
	}
	if err := os.WriteFile(filepath.Join(s.root, "notes.txt"), []byte("fixture"), 0600); err != nil {
		t.Fatal(err)
	}
	receipt, err := s.backup(context.Background(), "notes.txt", "file", nil, false)
	id := receipt.ID
	if err != nil {
		t.Fatal(err)
	}
	absent := strings.Repeat("0", 64)
	now := time.Now().UTC()
	if err := s.save(state{Source: "notes.txt", KeepLast: 1, Jobs: []job{
		{Kind: "backup", Status: "succeeded", Snapshot: id, Time: now},
		{Kind: "backup", Status: "succeeded", Snapshot: absent, Time: now.Add(-time.Hour)},
	}}); err != nil {
		t.Fatal(err)
	}
	tree := func() map[string]fs.FileInfo {
		t.Helper()
		files := map[string]fs.FileInfo{}
		if err := filepath.Walk(filepath.Join(s.data, "repository"), func(path string, info fs.FileInfo, err error) error {
			if err == nil {
				files[path] = info
			}
			return err
		}); err != nil {
			t.Fatal(err)
		}
		return files
	}
	before := tree()
	handler := s.handler()
	path := "/check?retention=1"
	if !s.limits.repository.acquire() {
		t.Fatal("slot unavailable")
	}
	busy := serveBackup(handler, "POST", path, "{}")
	s.limits.repository.release()
	if busy.Code != http.StatusConflict {
		t.Fatalf("validation overlapped another operation: %d", busy.Code)
	}
	result := serveBackup(handler, "POST", path, "{}")
	var validated struct {
		Revision string
		Missing  []string
	}
	if result.Code != http.StatusOK || json.Unmarshal(result.Body.Bytes(), &validated) != nil ||
		validated.Revision == "" || !reflect.DeepEqual(validated.Missing, []string{absent}) {
		t.Fatalf("validation: %d %s", result.Code, result.Body)
	}
	after := tree()
	if len(after) != len(before) {
		t.Fatal("validation changed repository directory entries")
	}
	for path, previous := range before {
		current := after[path]
		if current == nil || !os.SameFile(previous, current) || current.Size() != previous.Size() ||
			!current.ModTime().Equal(previous.ModTime()) {
			t.Fatalf("validation changed %s", path)
		}
	}
	// Even reverting a changed policy invalidates an earlier report.
	for _, body := range []string{`{"keepLast":2}`, `{"keepLast":1}`} {
		if r := serveBackup(handler, "POST", "/plan?retention=1", body); r.Code != http.StatusNoContent {
			t.Fatalf("policy update: %d %s", r.Code, r.Body)
		}
	}
	if got := serveBackup(handler, "GET", "/state", ""); strings.Contains(got.Body.String(), validated.Revision) {
		t.Fatal("policy changes retained an earlier validation revision")
	}
	if err := os.Rename(filepath.Join(s.data, "repository"), filepath.Join(s.data, "unavailable")); err != nil {
		t.Fatal(err)
	}
	if got := serveBackup(handler, "POST", path, "{}"); got.Code != http.StatusServiceUnavailable {
		t.Fatalf("unavailable repository was treated as a list: %d %s", got.Code, got.Body)
	}
}
