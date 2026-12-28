//go:build linux

package files

import (
	"context"
	"crypto/sha256"
	"fmt"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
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
