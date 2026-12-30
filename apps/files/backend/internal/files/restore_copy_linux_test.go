//go:build linux

package files

import (
	"context"
	"crypto/sha256"
	"fmt"
	"io"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"testing/iotest"
)

func TestRestoreCopy(t *testing.T) {
	s, root := service(t)
	if err := os.Mkdir(filepath.Join(root, "saved"), 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "report"), []byte("today"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink("saved", filepath.Join(root, "link")); err != nil {
		t.Fatal(err)
	}
	const both = "storage.shared.read,storage.shared.write"
	const target = "saved/then"
	h := s.Handler()
	do := func(mode, path, body, grants string, stop bool) int {
		r := httptest.NewRequest("POST", "/restore-copy?source=report&mode="+mode+"&target="+url.QueryEscape(path), strings.NewReader(body))
		r.Header.Set("X-Usecloud-User", "fixture")
		r.Header.Set("X-Usecloud-Permissions", grants)
		if mode == "create" {
			r.Header.Set("X-Usecloud-Copy-SHA256", fmt.Sprintf("%x", sha256.Sum256([]byte("usecloud-copy-v1\x00then"))))
			r.ContentLength = 4
		}
		if stop {
			ctx, cancel := context.WithCancel(r.Context())
			cancel()
			r = r.WithContext(ctx)
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w.Code
	}
	if do("preview", target, "", both, false) != 200 {
		t.Fatal("preview failed")
	}
	for _, tc := range []struct {
		path, body, grants string
		stop               bool
		status             int
	}{
		{target, "then", "storage.shared.read", false, 403}, {target, "then", "storage.shared.write", false, 403},
		{"report", "then", both, false, 400}, {"../bad", "then", both, false, 400}, {"link/new", "then", both, false, 403}, {"absent/new", "then", both, false, 404},
		{target, "then", both, true, 408}, {target, "the", both, false, 400}, {target, "then!", both, false, 400}, {target, "oops", both, false, 400},
	} {
		if got := do("create", tc.path, tc.body, tc.grants, tc.stop); got != tc.status {
			t.Errorf("%+v got %d", tc, got)
		}
	}
	dir := filepath.Join(root, "saved")
	if entries, err := os.ReadDir(dir); err != nil || len(entries) != 0 {
		t.Fatal("preview or failure left files")
	}
	var wg sync.WaitGroup
	codes := make(chan int, 2)
	for range 2 {
		wg.Go(func() { codes <- do("create", target, "then", both, false) })
	}
	wg.Wait()
	if a, b := <-codes, <-codes; !(a == 201 && b == 409 || a == 409 && b == 201) {
		t.Fatalf("concurrent results: %d %d", a, b)
	}
	if do("preview", target, "", both, false) != 409 {
		t.Fatal("collision not detected")
	}
	for p, want := range map[string]string{target: "then", "report": "today"} {
		data, err := os.ReadFile(filepath.Join(root, p))
		if err != nil || string(data) != want {
			t.Fatal("wrong bytes", p)
		}
	}
	if entries, err := os.ReadDir(dir); err != nil || len(entries) != 1 {
		t.Fatal("unexpected staging file")
	}
}

func TestRestoreCopyConflictBody(t *testing.T) {
	s, root := service(t)
	s.MaxUpload = maxRestoreCopy
	target := filepath.Join(root, "saved")
	if err := os.WriteFile(target, []byte("original"), 0600); err != nil {
		t.Fatal(err)
	}
	const grants = "storage.shared.read,storage.shared.write"
	body := strings.Repeat("x", maxRestoreCopy)
	for _, tc := range []struct {
		name     string
		size     int64
		grants   string
		status   int
		consumed int
	}{
		{"existing", maxRestoreCopy, grants, 409, maxRestoreCopy},
		{"empty", 0, grants, 409, 0},
		{"short", 5, grants, 400, 4},
		{"overlong", 4, grants, 400, 5},
		{"transport", 5, grants, 500, 4},
		{"cancelled", 4, grants, 408, 0},
		{"oversize", maxRestoreCopy + 1, grants, 413, 0},
		{"denied", 4, "storage.shared.read", 403, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			data := body
			if tc.name == "empty" {
				data = ""
			}
			if tc.name == "short" || tc.name == "transport" {
				data = body[:4]
			}
			input := strings.NewReader(data)
			r := httptest.NewRequest("POST", "/restore-copy?mode=create&source=report&target=saved", input)
			r.ContentLength = tc.size
			if tc.name == "transport" {
				r.Body = io.NopCloser(io.MultiReader(input, iotest.ErrReader(os.ErrExist)))
			}
			if tc.name == "cancelled" {
				ctx, cancel := context.WithCancel(r.Context())
				cancel()
				r = r.WithContext(ctx)
			}
			r.Header.Set("X-Usecloud-User", "fixture")
			r.Header.Set("X-Usecloud-Permissions", tc.grants)
			r.Header.Set("X-Usecloud-Copy-SHA256", fmt.Sprintf("%x", sha256.Sum256([]byte("usecloud-copy-v1\x00"+data))))
			w := httptest.NewRecorder()
			s.Handler().ServeHTTP(w, r)
			if n := len(data) - input.Len(); w.Code != tc.status || n != tc.consumed {
				t.Fatalf("status %d read %d, want %d/%d", w.Code, n, tc.status, tc.consumed)
			}
		})
	}
	if b, err := os.ReadFile(target); err != nil || string(b) != "original" {
		t.Fatal("target changed")
	}
	if files, err := os.ReadDir(root); err != nil || len(files) != 1 {
		t.Fatal("unexpected staging")
	}
}
