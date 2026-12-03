//go:build linux

package main

import (
	"archive/tar"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"
)

func trialArchive(t *testing.T, names ...string) []byte {
	t.Helper()
	var output bytes.Buffer
	writer := tar.NewWriter(&output)
	for _, name := range names {
		header := &tar.Header{Name: name, Mode: 0600, Typeflag: tar.TypeReg, Size: 1}
		if strings.HasSuffix(name, "/") {
			header.Typeflag, header.Size = tar.TypeDir, 0
		}
		if err := writer.WriteHeader(header); err != nil {
			t.Fatal(err)
		}
		if header.Size != 0 {
			if _, err := writer.Write([]byte("x")); err != nil {
				t.Fatal(err)
			}
		}
	}
	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}
	return output.Bytes()
}

func TestFolderTrialVerifiesEveryByteAndStructure(t *testing.T) {
	valid := trialArchive(t, "nested/", "nested/file", "empty/")
	result, err := verifyTrialRestore(context.Background(), bytes.NewReader(valid), int64(len(valid)), true)
	if err != nil || result != (trialRestoreResult{Bytes: int64(len(valid)), Folder: true, Files: 1, Dirs: 2}) {
		t.Fatalf("valid archive: %+v (%v)", result, err)
	}
	empty := trialArchive(t)
	if result, err := verifyTrialRestore(context.Background(), bytes.NewReader(empty), int64(len(empty)), true); err != nil || result.Bytes != 1024 {
		t.Fatalf("empty archive: %+v (%v)", result, err)
	}
	for name, data := range map[string][]byte{
		"truncated payload": trialArchive(t, "file")[:512],
		"bare EOF":          valid[:len(valid)-1024],
		"one end marker":    valid[:len(valid)-512],
		"trailing bytes":    append(append([]byte(nil), valid...), 1),
		"duplicate":         trialArchive(t, "file", "file"),
		"missing parent":    trialArchive(t, "missing/file"),
		"file parent":       trialArchive(t, "file", "file/child"),
		"unsafe path":       trialArchive(t, "../outside"),
		"unsafe component":  trialArchive(t, "unsafe."),
		"too deep":          trialArchive(t, strings.Repeat("x/", maxArchiveDepth)+"file"),
		"too many entries":  crowdedTrialArchive(t),
	} {
		t.Run(name, func(t *testing.T) {
			if _, err := verifyTrialRestore(context.Background(), bytes.NewReader(data), int64(len(data)), true); !errors.Is(err, errInvalidArchive) {
				t.Fatalf("accepted invalid archive: %v", err)
			}
		})
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := verifyTrialRestore(ctx, bytes.NewReader(valid), int64(len(valid)), true); !errors.Is(err, context.Canceled) {
		t.Fatalf("ignored cancellation: %v", err)
	}
}

func crowdedTrialArchive(t *testing.T) []byte {
	t.Helper()
	names := make([]string, maxArchiveEntries+1)
	for i := range names {
		names[i] = "entry-" + strconv.Itoa(i)
	}
	return trialArchive(t, names...)
}

func TestFolderTrialRestoresFromRestic(t *testing.T) {
	s := newFixture(t)
	if s.engine == "" {
		t.Skip("set USECLOUD_TEST_RESTIC to a verified Restic binary")
	}
	if err := os.MkdirAll(filepath.Join(s.root, "folder", "nested"), 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(s.root, "folder", "nested", "one.txt"), []byte("fixture"), 0600); err != nil {
		t.Fatal(err)
	}
	registry, err := loadPlans(s)
	if err != nil {
		t.Fatal(err)
	}
	handler := registry.handler()
	plan := createTestPlan(t, handler, `{"source":"folder","sourceKind":"directory"}`)
	snapshot := waitForSnapshot(t, handler, plan)
	route := "/restore?plan=" + plan + "&snapshot=" + snapshot
	trial := serveBackup(handler, "GET", route+"&trial=1", "")
	var result trialRestoreResult
	if err := json.Unmarshal(trial.Body.Bytes(), &result); err != nil || trial.Code != http.StatusOK ||
		!result.Folder || result.Files != 1 || result.Dirs != 1 || result.Bytes <= 0 {
		t.Fatalf("trial restore: %d %s", trial.Code, trial.Body)
	}
	for suffix, status := range map[string]int{"&browse=1": http.StatusOK, "&file=nested/one.txt": http.StatusOK, "": http.StatusOK} {
		if got := serveBackup(handler, "GET", route+suffix, ""); got.Code != status {
			t.Fatalf("normal restore %s: %d %s", suffix, got.Code, got.Body)
		} else if suffix == "" && int64(got.Body.Len()) != result.Bytes {
			t.Fatalf("archive size: %d", got.Body.Len())
		}
	}

	// Store a malformed TAR in this disposable repository to exercise the
	// public error path even though Restic can read the snapshot successfully.
	service := registry.plans[plan]
	cmd := service.command(context.Background(), nil, "backup", "--json", "--stdin", "--stdin-filename", "protected-directory.tar")
	cmd.Stdin = bytes.NewReader(trialArchive(t, "missing/file"))
	output, err := cmd.Output()
	if err != nil {
		t.Fatal(err)
	}
	var malformed string
	for line := range bytes.SplitSeq(output, []byte{'\n'}) {
		var event struct {
			Type string `json:"message_type"`
			ID   string `json:"snapshot_id"`
		}
		if json.Unmarshal(line, &event) == nil && event.Type == "summary" {
			malformed = event.ID
		}
	}
	if malformed == "" {
		t.Fatal("Restic did not report the malformed fixture snapshot")
	}
	service.mu.Lock()
	next := service.state
	next.Jobs = append([]job{{Kind: "backup", Status: "succeeded", Snapshot: malformed, Time: time.Now().UTC()}}, next.Jobs...)
	err = service.save(next)
	service.mu.Unlock()
	if err != nil {
		t.Fatal(err)
	}
	invalid := serveBackup(handler, "GET", "/restore?trial=1&plan="+plan+"&snapshot="+malformed, "")
	if invalid.Code != http.StatusUnprocessableEntity || !strings.Contains(invalid.Body.String(), "folder archive is invalid") {
		t.Fatalf("malformed trial: %d %s", invalid.Code, invalid.Body)
	}
	if files, err := filepath.Glob(filepath.Join(service.data, ".restore-*")); err != nil || len(files) != 0 {
		t.Fatalf("leftover staging after trial error: %v %v", files, err)
	}

}
