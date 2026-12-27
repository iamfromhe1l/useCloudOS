//go:build linux

package main

import (
	"archive/tar"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"

	"golang.org/x/sys/unix"
)

func newFixture(t *testing.T) *service {
	t.Helper()
	return &service{data: t.TempDir(), root: t.TempDir(), lifetime: context.Background(), engine: os.Getenv("USECLOUD_TEST_RESTIC"), limits: newOperationLimits()}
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
		if file, err := s.openSource(name, "file"); err == nil {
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
	command := s.command(context.Background(), nil, "dump", second.Snapshot, "/protected-file")
	command.Args[5] = key
	if got, err := command.Output(); err != nil || string(got) != "changed content" {
		t.Fatalf("independent recovery failed: %v", err)
	}
	download := &pausedDownload{
		ResponseRecorder: httptest.NewRecorder(),
		writing:          make(chan struct{}),
		resume:           make(chan struct{}),
	}
	finished := make(chan struct{})
	go func() {
		defer close(finished)
		handler.ServeHTTP(download, httptest.NewRequest("GET", "/restore?snapshot="+first.Snapshot, nil))
	}()
	t.Run("slow restore download leaves repository available", func(t *testing.T) {
		defer func() {
			close(download.resume)
			<-finished
		}()
		select {
		case <-download.writing:
		case <-time.After(10 * time.Second):
			t.Fatal("download did not reach response body")
		}
		responses := make(chan [3]int, 1)
		go func() {
			state := httptest.NewRecorder()
			handler.ServeHTTP(state, httptest.NewRequest("GET", "/state", nil))
			check := httptest.NewRecorder()
			handler.ServeHTTP(check, httptest.NewRequest("POST", "/check", nil))
			duplicate := httptest.NewRecorder()
			handler.ServeHTTP(duplicate, httptest.NewRequest("GET", "/restore?snapshot="+first.Snapshot, nil))
			responses <- [3]int{state.Code, check.Code, duplicate.Code}
		}()
		select {
		case got := <-responses:
			if got != [3]int{http.StatusOK, http.StatusNoContent, http.StatusConflict} {
				t.Fatalf("state and check during download returned %v", got)
			}
		case <-time.After(2 * time.Second):
			t.Fatal("state or integrity check blocked on the download")
		}
	})
	if t.Failed() {
		return
	}
	if download.Code != http.StatusOK || download.Body.String() != "original content" {
		t.Fatalf("paused download returned %d: %q", download.Code, download.Body)
	}
	wait("succeeded")
	write("after cancellation")
	call("POST", "/backup", "", http.StatusNoContent)
	call("POST", "/cancel", "", http.StatusNoContent)
	wait("cancelled")
	call("POST", "/backup", "", http.StatusNoContent)
	wait("succeeded")
}

type pausedDownload struct {
	*httptest.ResponseRecorder
	writing chan struct{}
	resume  chan struct{}
}

func (w *pausedDownload) Write(p []byte) (int, error) {
	close(w.writing)
	<-w.resume
	return w.ResponseRecorder.Write(p)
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

func TestDirectoryRoundTrip(t *testing.T) {
	s := newFixture(t)
	if s.engine == "" {
		t.Skip("set USECLOUD_TEST_RESTIC to a verified restic binary")
	}
	dir := filepath.Join(s.root, "photos")
	if err := os.MkdirAll(filepath.Join(dir, "nested", "empty"), 0700); err != nil {
		t.Fatal(err)
	}
	expected := map[string][]byte{
		"notes.txt":      []byte("original folder contents"),
		"nested/raw.bin": {0, 255, 0, 66},
	}
	for name, content := range expected {
		if err := os.WriteFile(filepath.Join(dir, name), content, 0600); err != nil {
			t.Fatal(err)
		}
	}
	receipt, err := s.backup(context.Background(), "photos", directorySource, nil, false)
	snapshot := receipt.ID
	if err != nil {
		t.Fatal(err)
	}
	// A restored folder must come from the repository even after its source changes.
	if err := os.RemoveAll(dir); err != nil {
		t.Fatal(err)
	}
	s.state = state{
		Source: "photos", SourceKind: directorySource,
		Jobs: []job{{Snapshot: snapshot}},
	}
	response := httptest.NewRecorder()
	s.handler().ServeHTTP(response, httptest.NewRequest("GET", "/restore?snapshot="+snapshot, nil))
	if response.Code != 200 || response.Header().Get("Content-Disposition") != "attachment; filename=photos.tar" {
		t.Fatalf("unexpected archive response %d %s", response.Code, response.Header().Get("Content-Disposition"))
	}
	reader := tar.NewReader(response.Body)
	emptyDir := false
	for {
		header, err := reader.Next()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			t.Fatal(err)
		}
		if header.Typeflag == tar.TypeDir {
			emptyDir = emptyDir || header.Name == "nested/empty/"
			continue
		}
		got, err := io.ReadAll(reader)
		if want, ok := expected[header.Name]; err != nil || !ok || !bytes.Equal(got, want) {
			t.Fatalf("restored entry %q differs: %v", header.Name, err)
		}
		delete(expected, header.Name)
	}
	if len(expected) != 0 || !emptyDir {
		t.Fatalf("missing files or empty directory: %v", expected)
	}
}

func TestDirectoryStageRejectsLinksAndExcessOutput(t *testing.T) {
	s := newFixture(t)
	dir := filepath.Join(s.root, "photos")
	if err := os.Mkdir(dir, 0700); err != nil {
		t.Fatal(err)
	}
	outside := filepath.Join(t.TempDir(), "private")
	if err := os.WriteFile(outside, []byte("private"), 0600); err != nil {
		t.Fatal(err)
	}
	link := filepath.Join(dir, "link")
	if err := os.Symlink(outside, link); err != nil {
		t.Fatal(err)
	}
	stage := func(out io.Writer) error {
		f, err := s.openSource("photos", directorySource)
		if err != nil {
			t.Fatal(err)
		}
		defer f.Close()
		return archiveDirectory(context.Background(), out, f)
	}
	var output bytes.Buffer
	if err := stage(&output); err == nil || bytes.Contains(output.Bytes(), []byte("private")) {
		t.Fatal("linked content was accepted")
	}
	if err := os.Remove(link); err != nil {
		t.Fatal(err)
	}
	fifo := filepath.Join(dir, "pipe")
	if err := unix.Mkfifo(fifo, 0600); err != nil {
		t.Fatal(err)
	}
	if err := stage(io.Discard); err == nil {
		t.Fatal("special file was accepted")
	}
	if err := os.Remove(fifo); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "image"), make([]byte, 16), 0600); err != nil {
		t.Fatal(err)
	}
	output.Reset()
	if err := stage(&limitedStage{Writer: &output, remaining: 512}); err == nil || output.Len() > 512 {
		t.Fatal("stage exceeded its output limit")
	}
}

func TestBackupToMountedMedia(t *testing.T) {
	s := newFixture(t)
	s.mediaPath = os.Getenv("USECLOUD_TEST_MEDIA")
	if s.mediaPath == "" || s.engine == "" {
		t.Skip("requires a disposable mount and a verified restic binary")
	}
	testDir := filepath.Join(s.root, "photos")
	if err := os.Mkdir(testDir, 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(testDir, "picture.bin"), []byte{66, 0, 255}, 0600); err != nil {
		t.Fatal(err)
	}
	handler := s.handler()
	call := func(method, path, body string) *httptest.ResponseRecorder {
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, httptest.NewRequest(method, path, bytes.NewBufferString(body)))
		return response
	}
	if response := call("POST", "/plan", `{"source":"photos","sourceKind":"directory","destination":"media"}`); response.Code != 204 {
		t.Fatalf("configure mount: %d %s", response.Code, response.Body)
	}
	repo := filepath.Join(s.mediaPath, s.state.MediaID)
	defer os.RemoveAll(repo)
	wait := func(status string) job {
		t.Helper()
		deadline := time.Now().Add(20 * time.Second)
		for time.Now().Before(deadline) {
			response := call("GET", "/state", "")
			var current state
			if err := json.Unmarshal(response.Body.Bytes(), &current); err != nil {
				t.Fatal(err)
			}
			if len(current.Jobs) > 0 && current.Jobs[0].Status != "running" {
				if current.Jobs[0].Status != status {
					t.Fatalf("expected %s, got %+v", status, current.Jobs[0])
				}
				return current.Jobs[0]
			}
			time.Sleep(25 * time.Millisecond)
		}
		t.Fatal("operation timed out")
		return job{}
	}
	start := func() {
		t.Helper()
		if response := call("POST", "/backup", ""); response.Code != 204 {
			t.Fatalf("start backup: %d %s", response.Code, response.Body)
		}
	}
	start()
	first := wait("succeeded")
	if _, err := os.Stat(filepath.Join(repo, "config")); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(s.data, "repository")); !os.IsNotExist(err) {
		t.Fatal("external backup created a fallback repository")
	}

	attached := s.mediaPath
	s.mediaPath = filepath.Join(t.TempDir(), "unmounted")
	if err := os.Mkdir(s.mediaPath, 0700); err != nil {
		t.Fatal(err)
	}
	start()
	if got := wait("failed"); got.Error != errMediaUnavailable.Error() || got.Snapshot != "" {
		t.Fatalf("unavailable drive unexpectedly produced a restore point: %+v", got)
	}
	for _, suffix := range []string{"", "&browse=1", "&file=picture.bin"} {
		if got := call("GET", "/restore?snapshot="+first.Snapshot+suffix, ""); got.Code != 503 {
			t.Fatalf("restore from missing media returned %d", got.Code)
		}
	}
	if _, err := os.Stat(filepath.Join(s.data, "repository")); !os.IsNotExist(err) {
		t.Fatal("unavailable drive created a fallback repository")
	}

	s.mediaPath = attached
	moved := repo + "-disconnected"
	if err := os.Rename(repo, moved); err != nil {
		t.Fatal(err)
	}
	defer os.RemoveAll(moved)
	start()
	if got := wait("failed"); got.Error != errMediaUnavailable.Error() {
		t.Fatalf("empty replacement media did not fail safely: %+v", got)
	}
	if err := os.Rename(moved, repo); err != nil {
		t.Fatal(err)
	}
	registry, err := loadPlans(s)
	if err != nil {
		t.Fatal(err)
	}
	response := serveBackup(registry.handler(), "GET", "/restore?plan=default&snapshot="+first.Snapshot, "")
	if response.Code != 200 {
		t.Fatalf("restore legacy drive plan after reconnect: %d %s", response.Code, response.Body)
	}
	archive := tar.NewReader(response.Body)
	header, err := archive.Next()
	if err != nil || header.Name != "picture.bin" {
		t.Fatalf("expected picture.bin after reconnect: %v", err)
	}
	contents, err := io.ReadAll(archive)
	if err != nil || !bytes.Equal(contents, []byte{66, 0, 255}) {
		t.Fatalf("restored external bytes differ: %v", err)
	}
	selected := serveBackup(registry.handler(), "GET", "/restore?plan=default&snapshot="+first.Snapshot+"&file=picture.bin", "")
	if selected.Code != 200 || !bytes.Equal(selected.Body.Bytes(), []byte{66, 0, 255}) {
		t.Fatalf("selective download from reconnected media returned %d", selected.Code)
	}

}
