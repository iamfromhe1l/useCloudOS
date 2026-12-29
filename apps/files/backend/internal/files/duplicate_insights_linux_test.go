package files

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"slices"
	"strings"
	"testing"
	"time"

	"golang.org/x/sys/unix"
	d "usecloudos/apps/files/internal/duplicateinsights"
)

func duplicateFixture(t *testing.T) (*Service, string) {
	t.Helper()
	s, root := service(t)
	s.Writable = false
	if err := os.MkdirAll(root+"/p/sub", 0700); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"a", "sub/b", ".hidden", ".upload-private"} {
		if err := os.WriteFile(root+"/p/"+name, []byte("marker"), 0600); err != nil {
			t.Fatal(err)
		}
	}
	return s, root + "/p"
}

func duplicateHTTP(t *testing.T, h http.Handler, query string, status int) string {
	t.Helper()
	r := httptest.NewRequest("GET", duplicateInternal+"?"+query, nil)
	r.Header.Set("X-Usecloud-User", "synthetic")
	r.Header.Set("X-Usecloud-Permissions", "storage.shared.read")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	b := w.Body.String()
	if w.Code != status || w.Header().Get("Cache-Control") != "no-store" || strings.Contains(b, "marker") || strings.Contains(b, fmt.Sprintf("%x", sha256.Sum256([]byte("marker")))) || strings.Contains(b, ".upload-") {
		t.Fatal(w.Code, b)
	}
	if status != 200 && strings.Contains(b, "sub/b") {
		t.Fatal("disclosure")
	}
	return b
}

func TestDuplicateInsightsBoundary(t *testing.T) {
	s, dir := duplicateFixture(t)
	if err := os.WriteFile(dir+"/different", []byte("differ"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(dir+"/unique", []byte("longer payload"), 0600); err != nil {
		t.Fatal(err)
	}
	h := s.Handler()
	for _, tc := range []struct {
		path, user, grant string
		code              int
	}{
		{"/duplicate-insights", "synthetic", "storage.shared.read", 404},
		{duplicateInternal, "", "storage.shared.read", 401},
		{duplicateInternal, "synthetic", "storage.shared.write", 403},
		{duplicateInternal, "synthetic", "storage.shared.read,storage.shared.write", 403},
		{duplicateInternal, "synthetic", "storage.shared.read", 403},
	} {
		r := httptest.NewRequest("GET", tc.path+"?path=p", nil)
		r.Header.Set("X-Usecloud-User", tc.user)
		r.Header.Set("X-Usecloud-Permissions", tc.grant)
		if tc.path == duplicateInternal && tc.user != "" && tc.grant == "storage.shared.read" {
			r.Header.Add("X-Usecloud-User", "second")
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != tc.code || strings.Contains(w.Body.String(), "totals") {
			t.Fatal(w.Code, w.Body.String())
		}
	}
	for _, tc := range []struct {
		name, path, header, value string
		code                      int
	}{
		{"family identity", duplicateInternal, "X-Usecloud-Family-Identity", "synthetic", 403},
		{"duplicate permissions", duplicateInternal, "X-Usecloud-Permissions", "storage.shared.read", 403},
		{"encoded private path", "/%5Finternal/duplicate-insights", "", "", 400},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r := httptest.NewRequest("GET", tc.path+"?path=p", nil)
			r.Header.Set("X-Usecloud-User", "synthetic")
			r.Header.Set("X-Usecloud-Permissions", "storage.shared.read")
			if tc.header != "" {
				r.Header.Add(tc.header, tc.value)
			}
			w := httptest.NewRecorder()
			h.ServeHTTP(w, r)
			body := w.Body.String()
			if w.Code != tc.code || w.Header().Get("Cache-Control") != "no-store" || strings.Contains(body, "totals") || strings.Contains(body, "groups") || strings.Contains(body, "p/sub/b") {
				t.Fatal(w.Code, body)
			}
		})
	}
	for _, q := range []string{"", "path=", "path=.", "path=../p", "path=/p", "path=p&path=x", "path=p&root=family", "path=p&hidden=2", "path=p/.hidden", "path=p/.upload-x&hidden=1", "path=p%00"} {
		duplicateHTTP(t, h, q, 400)
	}
	for hidden := 0; hidden <= 1; hidden++ {
		var out duplicateResult
		b := duplicateHTTP(t, h, fmt.Sprintf("path=p&hidden=%d", hidden), 200)
		if json.Unmarshal([]byte(b), &out) != nil || !out.Complete || out.Hidden != (hidden == 1) || out.Totals == nil || out.Totals.Files != 4+hidden || out.Totals.DuplicateBytes != int64(6+hidden*6) || len(out.Totals.Groups) != 1 {
			t.Fatal(b)
		}
		paths := out.Totals.Groups[0].Paths
		if len(paths) != 2+hidden || !slices.Contains(paths, "p/a") || !slices.Contains(paths, "p/sub/b") {
			t.Fatal(paths)
		}
	}
	opened := 0
	result, err := s.findDuplicates(t.Context(), "p", false, func(ctx context.Context, f *os.File) (*os.File, error) {
		opened++
		return reopenPinned(ctx, f)
	})
	if err != nil || !result.Complete || opened != 3 {
		t.Fatal(err, result, opened)
	}
	for _, name := range []string{"a", "sub/b"} {
		if b, err := os.ReadFile(dir + "/" + name); err != nil || string(b) != "marker" {
			t.Fatal("modified")
		}
	}
}

func TestDuplicateInsightsLimitsAndUnsafe(t *testing.T) {
	for _, kind := range []string{"symlink", "fifo", "hardlink", "bytes", "depth", "files", "groups", "path", "empty", "exact"} {
		t.Run(kind, func(t *testing.T) {
			s, dir := duplicateFixture(t)
			must := func(err error) {
				t.Helper()
				if err != nil {
					t.Fatal(err)
				}
			}
			want := "limit"
			switch kind {
			case "symlink":
				must(os.Symlink("../outside", dir+"/link"))
				want = "unsupported"
			case "fifo":
				must(unix.Mkfifo(dir+"/fifo", 0600))
				want = "unsupported"
			case "hardlink":
				must(os.Link(dir+"/a", dir+"/../alias"))
				want = "unsupported"
			case "depth":
				must(os.MkdirAll(dir+strings.Repeat("/nested", 33), 0700))
			case "files":
				for i := 0; i < 999; i++ {
					must(os.WriteFile(fmt.Sprintf("%s/%d", dir, i), nil, 0600))
				}
			case "groups":
				for i := 0; i < 51; i++ {
					for j := 0; j < 2; j++ {
						must(os.WriteFile(fmt.Sprintf("%s/g%d-%d", dir, i, j), []byte{byte(i)}, 0600))
					}
				}
			case "path":
				scan := usageScan{svc: s, left: usageEntries, pathBudget: 1}
				if totals, reason := scan.duplicateReview(t.Context(), "p", reopenPinned); totals != nil || reason != "limit" {
					t.Fatal(reason)
				}
				return
			default:
				size := int64(d.MaxHashBytes/2 + 1)
				if kind == "empty" {
					size = 0
				}
				if kind == "exact" {
					size--
				}
				for _, file := range []string{"/a", "/sub/b"} {
					must(os.Truncate(dir+file, size))
				}
				if kind != "bytes" {

					want = ""
				}
			}
			opened := 0
			out, err := s.findDuplicates(t.Context(), "p", false, func(ctx context.Context, f *os.File) (*os.File, error) { opened++; return reopenPinned(ctx, f) })
			if err != nil || out.Reason != want || out.Complete != (want == "") || (out.Totals == nil) != (want != "") {
				t.Fatal(err, out)
			}
			if want != "" && kind != "groups" && opened != 0 {
				t.Fatal("read before eligibility", opened)
			}
			if kind == "empty" && (opened != 0 || len(out.Totals.Groups) != 0) {
				t.Fatal(out)
			}
			if kind == "exact" && out.Totals.DuplicateBytes != d.MaxHashBytes/2 {
				t.Fatal(out)
			}
		})
	}
}
func TestDuplicateInsightsChange(t *testing.T) {
	for _, kind := range []string{"sameSize", "directory", "link", "replace", "short", "reopen"} {
		t.Run(kind, func(t *testing.T) {
			s, dir := duplicateFixture(t)
			reopen := reopenPinned
			var mutateErr error
			if kind == "short" || kind == "reopen" {
				reopen = func(ctx context.Context, f *os.File) (*os.File, error) {
					if kind == "reopen" {
						return nil, unix.EXDEV
					}
					real, err := reopenPinned(ctx, f)
					if err == nil {
						_, mutateErr = real.Seek(1, 0)
					}
					return real, err
				}
			}
			if kind != "short" && kind != "reopen" {
				calls := 0
				reopen = func(ctx context.Context, f *os.File) (*os.File, error) {
					calls++
					if calls == 2 {
						switch kind {
						case "sameSize":
							mutateErr = os.WriteFile(dir+"/a", []byte("edited"), 0600)
						case "directory":
							mutateErr = os.Rename(dir, dir+"-moved")
						case "link":
							mutateErr = os.Link(dir+"/a", dir+"/../after")
						case "replace":
							mutateErr = os.Rename(dir+"/.hidden", dir+"/a")
						}
					}
					return reopenPinned(ctx, f)
				}
			}
			out, err := s.findDuplicates(t.Context(), "p", false, reopen)
			if mutateErr != nil || err != nil || out.Complete || out.Totals != nil || out.Reason == "" {
				t.Fatal(err, mutateErr, out)
			}
		})
	}
}
func TestDuplicateInsightsCancel(t *testing.T) {
	s, _ := duplicateFixture(t)
	entered, release := make(chan struct{}), make(chan struct{})
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	done := make(chan error, 1)
	go func() {
		_, err := s.findDuplicates(ctx, "p", false, func(ctx context.Context, probe *os.File) (*os.File, error) {
			close(entered)
			<-release
			return reopenPinned(ctx, probe)
		})
		done <- err
	}()
	select {
	case <-entered:
	case <-time.After(time.Second):
		t.Fatal("not entered")
	}
	cancel()
	if !errors.Is(<-done, context.Canceled) {
		t.Fatal("cancel")
	}
	h := s.Handler()
	duplicateHTTP(t, h, "path=p", 429)
	close(release)
	deadline := time.Now().Add(time.Second)
	for len(s.usageSlot) > 0 && time.Now().Before(deadline) {
		time.Sleep(time.Millisecond)
	}
	duplicateHTTP(t, h, "path=p", 200)
}

func TestDuplicateResponseBoundAndDeadline(t *testing.T) {
	s, dir := duplicateFixture(t)
	for i := 0; i < 200; i++ {
		name := fmt.Sprintf("%s/%s%03d", dir, strings.Repeat("&", 230), i)
		if err := os.WriteFile(name, []byte("marker"), 0600); err != nil {
			t.Fatal(err)
		}
	}
	h := s.Handler()
	if got := duplicateHTTP(t, h, "path=p", 200); got != `{"path":"p","hidden":false,"complete":false,"reason":"limit"}` {
		t.Fatal("unbounded or incomplete result")
	}
	ctx, cancel := context.WithDeadline(t.Context(), time.Now().Add(-time.Second))
	defer cancel()
	w := httptest.NewRecorder()
	r := httptest.NewRequestWithContext(ctx, "GET", duplicateInternal+"?path=p", nil)
	r.Header.Set("X-Usecloud-User", "synthetic")
	r.Header.Set("X-Usecloud-Permissions", "storage.shared.read")
	h.ServeHTTP(w, r)
	if w.Code != 504 || strings.Contains(w.Body.String(), "totals") {
		t.Fatal(w.Code, w.Body.String())
	}
}
