//go:build linux

package files

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"golang.org/x/sys/unix"
)

func TestCopyRegularFileNoOverwrite(t *testing.T) {
	s, root := service(t)
	if err := s.Mkdir("examples"); err != nil {
		t.Fatal(err)
	}
	const source = "examples/notes.txt"
	const content = "sample UTF-8 data 🌿"
	if err := s.Upload(source, strings.NewReader(content)); err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	if err := s.Copy(ctx, source, "notes copy.txt"); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{source, "examples/notes copy.txt"} {
		data, err := os.ReadFile(filepath.Join(root, name))
		if err != nil || string(data) != content {
			t.Fatalf("%s: wrong data or read failure: %v", name, err)
		}
	}
	if err := os.WriteFile(filepath.Join(root, "examples", "other.txt"), []byte("existing"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := s.Copy(ctx, source, "other.txt"); !errors.Is(err, os.ErrExist) {
		t.Fatalf("want conflict, got %v", err)
	}
	if data, err := os.ReadFile(filepath.Join(root, "examples", "other.txt")); err != nil || string(data) != "existing" {
		t.Fatalf("destination changed: %q, %v", data, err)
	}
	if err := s.Copy(ctx, source, "notes.txt"); !errors.Is(err, os.ErrExist) {
		t.Fatalf("copy onto source: %v", err)
	}
}

func TestCopyRejectsUnsupportedEntriesAndDoesNotPublishFailures(t *testing.T) {
	s, root := service(t)
	if err := s.Upload("source.txt", strings.NewReader("four")); err != nil {
		t.Fatal(err)
	}
	if err := s.Mkdir("folder"); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink("source.txt", filepath.Join(root, "link.txt")); err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	if err := s.Copy(ctx, "source.txt", "folder/invalid.txt"); !errors.Is(err, ErrPath) {
		t.Fatalf("nested target accepted: %v", err)
	}
	if err := s.Copy(ctx, "folder", "rejected"); !errors.Is(err, unix.EINVAL) {
		t.Fatalf("copied folder: %v", err)
	}
	if err := s.Copy(ctx, "link.txt", "rejected"); err == nil {
		t.Fatal("copied a symbolic link")
	}
	cancelled, cancel := context.WithCancel(ctx)
	cancel()
	if err := s.Copy(cancelled, "source.txt", "rejected"); !errors.Is(err, context.Canceled) {
		t.Fatalf("cancelled copy: %v", err)
	}
	s.MaxUpload = 2
	if err := s.Copy(ctx, "source.txt", "rejected"); !errors.Is(err, unix.EFBIG) {
		t.Fatalf("oversized copy: %v", err)
	}
	entries, err := os.ReadDir(root)
	if err != nil {
		t.Fatal(err)
	}
	if len(entries) != 3 {
		t.Fatalf("failed copy left entries: %v", entries)
	}
	s.Writable = false
	if err := s.Copy(ctx, "source.txt", "rejected"); !errors.Is(err, os.ErrPermission) {
		t.Fatalf("read-only storage accepted copy: %v", err)
	}
}

type cancelOnRead struct{ cancel context.CancelFunc }

func (r cancelOnRead) Read(p []byte) (int, error) {
	r.cancel()
	return copy(p, "partial"), nil
}

func TestCancelledWriteRemovesTemporaryFile(t *testing.T) {
	s, root := service(t)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	if err := s.upload(ctx, "not-published.txt", cancelOnRead{cancel}); !errors.Is(err, context.Canceled) {
		t.Fatalf("want cancellation, got %v", err)
	}
	entries, err := os.ReadDir(root)
	if err != nil || len(entries) != 0 {
		t.Fatalf("cancelled copy writer left data: %v %v", entries, err)
	}
}

func TestCopyHTTPRequiresReadAndWrite(t *testing.T) {
	s, _ := service(t)
	if err := s.Upload("source.txt", strings.NewReader("source")); err != nil {
		t.Fatal(err)
	}
	h := s.Handler()
	for _, tc := range []struct {
		name, grants, body string
		status             int
	}{
		{"missing read", "storage.shared.write", `{"source":"source.txt","name":"copy.txt"}`, 403},
		{"missing write", "storage.shared.read", `{"source":"source.txt","name":"copy.txt"}`, 403},
		{"missing input", "storage.shared.read,storage.shared.write", `{"source":"source.txt"}`, 400},
		{"ambiguous target", "storage.shared.read,storage.shared.write", `{"source":"source.txt","folder":"Archive","name":"other"}`, 400},
		{"trailing document", "storage.shared.read,storage.shared.write", `{"source":"source.txt","name":"copy.txt"}{}`, 400},
		{"copy", "storage.shared.read,storage.shared.write", `{"source":"source.txt","name":"copy.txt"}`, 204},
		{"conflict", "storage.shared.read,storage.shared.write", `{"source":"source.txt","name":"copy.txt"}`, 409},
	} {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodPost, "/copy", strings.NewReader(tc.body))
			req.Header.Set("X-Usecloud-User", "test-owner")
			req.Header.Set("X-Usecloud-Permissions", tc.grants)
			out := httptest.NewRecorder()
			h.ServeHTTP(out, req)
			if out.Code != tc.status {
				t.Fatalf("got %d, want %d: %s", out.Code, tc.status, out.Body)
			}
		})
	}
}

func TestCopyToSharedFolder(t *testing.T) {
	s, root := service(t)
	ctx := context.Background()
	if err := s.Mkdir("Inbox"); err != nil {
		t.Fatal(err)
	}
	if err := s.Upload("Inbox/report.txt", strings.NewReader("original")); err != nil {
		t.Fatal(err)
	}
	if err := s.Mkdir("Other"); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink("Other", filepath.Join(root, "shortcut")); err != nil {
		t.Fatal(err)
	}
	for _, folder := range []string{"Inbox", "missing", "shortcut", "../outside", "/absolute", "Inbox/.."} {
		if err := s.CopyTo(ctx, "Inbox/report.txt", folder); err == nil {
			t.Fatalf("unexpected target %q", folder)
		}
	}
	if err := s.CopyTo(ctx, "shortcut/report.txt", ""); !errors.Is(err, unix.ELOOP) {
		t.Fatal("followed source link")
	}
	if err := s.CopyTo(ctx, "Inbox/report.txt", ""); err != nil {
		t.Fatal(err)
	}
	if err := s.CopyTo(ctx, "Inbox/report.txt", ""); !errors.Is(err, os.ErrExist) {
		t.Fatal(err)
	}
	if err := s.Mkdir("Archive"); err != nil {
		t.Fatal(err)
	}
	s.MaxUpload = 1
	if err := s.CopyTo(ctx, "Inbox/report.txt", "Archive"); !errors.Is(err, unix.EFBIG) {
		t.Fatal(err)
	}
	s.Writable = false
	if err := s.CopyTo(ctx, "Inbox/report.txt", "Archive"); !errors.Is(err, os.ErrPermission) {
		t.Fatal(err)
	}
}

type copyDeadlineRecorder struct {
	*httptest.ResponseRecorder
	deadline time.Time
}

func (r *copyDeadlineRecorder) SetReadDeadline(d time.Time) error { r.deadline = d; return nil }

func TestDeniedCopyDrainsOnlyBoundedEnvelope(t *testing.T) {
	s, root := service(t)
	if err := s.Upload("original.txt", strings.NewReader("sample")); err != nil {
		t.Fatal(err)
	}
	if err := s.Mkdir("Archive"); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		name, body string
		drain      bool
	}{
		{"current folder", `{"source":"original.txt","name":"copy.txt"}`, true},
		{"another folder", `{"source":"original.txt","folder":"Archive"}`, true},
		{"over limit", strings.Repeat(" ", copyBodyLimit+1), false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			body := strings.NewReader(tc.body)
			req := httptest.NewRequest(http.MethodPost, "/copy", body)
			req.Header.Set("X-Usecloud-User", "test-owner")
			req.Header.Set("X-Usecloud-Permissions", "storage.shared.write")
			out := &copyDeadlineRecorder{ResponseRecorder: httptest.NewRecorder()}
			start := time.Now()
			s.Handler().ServeHTTP(out, req)
			if out.Code != http.StatusForbidden {
				t.Fatalf("status %d, want 403", out.Code)
			}
			if tc.drain {
				if body.Len() != 0 || out.deadline.Before(start) || out.deadline.After(time.Now().Add(time.Second)) {
					t.Fatal("expected a bounded drain before denying the copy")
				}
			} else if body.Len() != len(tc.body) || !out.deadline.IsZero() {
				t.Fatal("read oversized denied request")
			}
			for _, dst := range []string{"copy.txt", "Archive/original.txt"} {
				if _, err := os.Stat(filepath.Join(root, dst)); !os.IsNotExist(err) {
					t.Fatalf("unexpected destination: %v", err)
				}
			}
		})
	}
}
