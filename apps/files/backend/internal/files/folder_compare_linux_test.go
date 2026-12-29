package files

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"golang.org/x/sys/unix"
)

const testCompare = "?left=L&right=R&hidden=0&mode=content"

func compareFixture(t *testing.T) (*Service, string) {
	t.Helper()
	s, root := service(t)
	s.Writable = false
	for _, dir := range []string{"L", "R"} {
		if err := os.Mkdir(root+"/"+dir, 0700); err != nil {
			t.Fatal(err)
		}
	}
	return s, root
}

func compareRequest(s *Service, path string, edit func(*http.Request)) *httptest.ResponseRecorder {
	r := httptest.NewRequest("GET", path, nil)
	r.Header.Set("X-Usecloud-User", "reader")
	r.Header.Set("X-Usecloud-Permissions", "storage.shared.read")
	if edit != nil {
		edit(r)
	}
	w := httptest.NewRecorder()
	s.Handler().ServeHTTP(w, r)
	return w
}

func comparisonBody(t *testing.T, s *Service, query string) string {
	t.Helper()
	w := compareRequest(s, compareInternal+query, nil)
	if w.Code != 200 || w.Header().Get("Cache-Control") != "no-store" {
		t.Fatal(w.Code, w.Body.String())
	}
	return w.Body.String()
}

func compareFile(t *testing.T, name, body string) {
	t.Helper()
	if err := os.WriteFile(name, []byte(body), 0600); err != nil {
		t.Fatal(err)
	}
}

func TestCompareTreesWire(t *testing.T) {
	s, root := compareFixture(t)
	if got := comparisonBody(t, s, testCompare); !strings.Contains(got, `"differences":[]`) {
		t.Fatal(got)
	}
	for _, name := range []string{"L/sub", "R/sub", "R/type", "L/empty"} {
		if err := os.Mkdir(root+"/"+name, 0700); err != nil {
			t.Fatal(err)
		}
	}
	for name, value := range map[string]string{"L/a": "secret", "R/a": "public", "L/sub/b": "a", "R/sub/b": "ab", "L/type": "a", "R/new": "", "L/z": "", "R/z": "", "L/s": "match", "R/s": "match", "L/.private": "x", "L/.upload-private": "x"} {
		compareFile(t, root+"/"+name, value)
	}
	const want = `{"left":"L","right":"R","hidden":false,"mode":"content","complete":true,"summary":{"onlyLeft":1,"onlyRight":1,"sizeChanged":1,"contentChanged":1,"typeChanged":1,"sameContent":2,"sameSize":0,"sameDirectory":1},"differences":[{"path":"a","status":"contentChanged","leftSize":6,"rightSize":6},{"path":"empty","status":"onlyLeft","leftKind":"directory","leftSize":0},{"path":"new","status":"onlyRight","rightKind":"file","rightSize":0},{"path":"sub/b","status":"sizeChanged","leftSize":1,"rightSize":2},{"path":"type","status":"typeChanged","leftKind":"file","leftSize":1,"rightKind":"directory","rightSize":0}]}`
	if got := comparisonBody(t, s, testCompare); got != want {
		t.Fatal(got)
	}
	got := comparisonBody(t, s, "?left=R&right=L&hidden=1&mode=metadata")
	for _, part := range []string{`"sameSize":3`, `"sameContent":0`, `"contentChanged":0`, `"path":".private","status":"onlyRight"`, `"path":"sub/b","status":"sizeChanged","leftSize":2,"rightSize":1`} {
		if !strings.Contains(got, part) || strings.Contains(got, ".upload-") {
			t.Fatal(got)
		}
	}
	for _, mode := range []string{"metadata", "content"} {
		opens := 0
		out := s.reviewTrees(t.Context(), compareQuery{"L", "R", false, mode}, func(ctx context.Context, p *os.File) (*os.File, error) {
			opens++
			return reopenPinned(ctx, p)
		})
		if !out.Complete || mode == "metadata" && opens != 0 || mode == "content" && opens != 4 {
			t.Fatal(mode, opens, out)
		}
	}
	if data, err := os.ReadFile(root + "/L/a"); err != nil || string(data) != "secret" {
		t.Fatal("modified")
	}
}

func TestCompareBoundary(t *testing.T) {
	s, _ := compareFixture(t)
	if got := compareRequest(s, "/folder-compare"+testCompare, nil); got.Code != 404 {
		t.Fatal(got.Code)
	}
	for _, bad := range []string{"left=L", "left=L&right=L", "left=L&right=L/sub", "left=R/sub&right=R", "left=..&right=R", "left=/abs&right=R", "left=.a&right=R", "left=.upload-x&right=R", "left=L&left=R", "%6Ceft=L&right=R", "left=L&&right=R", "left=L&right=R&extra=x"} {
		if w := compareRequest(s, compareInternal+"?"+bad+"&hidden=0&mode=metadata", nil); w.Code != 400 {
			t.Fatal(bad, w.Code)
		}
	}
	for _, path := range []string{"/%5Finternal/folder-compare" + testCompare, compareInternal + strings.Replace(testCompare, "0", "2", 1), compareInternal + testCompare + "x"} {
		if w := compareRequest(s, path, nil); w.Code != 400 {
			t.Fatal(path, w.Code)
		}
	}
	for _, header := range []string{"Range", "If-Match", "If-Range", "If-None-Match", "If-Modified-Since", "If-Unmodified-Since", "Upgrade", "Trailer", "body", "X-Usecloud-Family-Identity", "X-Usecloud-Permissions", "X-Usecloud-User"} {
		w := compareRequest(s, compareInternal+testCompare, func(r *http.Request) {
			if header == "body" {
				r.ContentLength = 1
			} else {
				r.Header.Add(header, "")
			}
		})
		want := 400
		if strings.HasPrefix(header, "X-") {
			want = 403
		}
		if w.Code != want || strings.Contains(w.Body.String(), "summary") {
			t.Fatal(header, w.Code)
		}
	}
}

func TestCompareIncomplete(t *testing.T) {
	for _, kind := range []string{"symlink", "fifo", "hardlink", "missing", "rows", "hash", "files", "depth"} {
		t.Run(kind, func(t *testing.T) {
			s, root := compareFixture(t)
			name := root + "/L/item"
			var err error
			reason := "limit"
			switch kind {
			case "symlink":
				err = os.Symlink(root+"/R", name)
				reason = "unsupported"
			case "fifo":
				err = unix.Mkfifo(name, 0600)
				reason = "unsupported"
			case "hardlink":
				compareFile(t, name, "x")
				err = os.Link(name, root+"/R/item")
				reason = "unsupported"
			case "missing":
				err = os.Rename(root+"/R", root+"/other")
				reason = "unavailable"
			case "depth":
				err = os.MkdirAll(root+"/L"+strings.Repeat("/x", 33), 0700)
			case "rows", "files":
				n := 257
				if kind == "files" {
					n = 501
				}
				for i := 0; i < n; i++ {
					compareFile(t, fmt.Sprintf("%s/L/%d", root, i), "")
					if kind == "files" {
						compareFile(t, fmt.Sprintf("%s/R/%d", root, i), "")
					}
				}
			case "hash":
				for _, path := range []string{name, root + "/R/item"} {
					compareFile(t, path, "")
					if err := os.Truncate(path, (64<<20)+1); err != nil {
						t.Fatal(err)
					}
				}
			}
			if err != nil {
				t.Fatal(err)
			}
			got := comparisonBody(t, s, testCompare)
			if got != `{"left":"L","right":"R","hidden":false,"mode":"content","complete":false,"reason":"`+reason+`"}` {
				t.Fatal(got)
			}
		})
	}
}

func TestCompareReplacedAndCancelled(t *testing.T) {
	s, root := compareFixture(t)
	for _, dir := range []string{"L", "R"} {
		compareFile(t, root+"/"+dir+"/a", "abc")
	}
	q := compareQuery{"L", "R", false, "content"}
	entered, release := make(chan struct{}), make(chan struct{})
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	done := make(chan []byte, 1)
	go func() {
		body, _ := s.compareFolders(ctx, q, func(context.Context, *os.File) (*os.File, error) {
			close(entered)
			<-release
			return nil, ctx.Err()
		})
		done <- body
	}()
	select {
	case <-entered:
	case <-time.After(time.Second):
		t.Fatal("no read")
	}
	cancel()
	if body := <-done; body != nil {
		t.Fatal("partial")
	}
	if w := compareRequest(s, compareInternal+testCompare, nil); w.Code != 429 {
		t.Fatal(w.Code)
	}
	close(release)
	select {
	case s.usageSlot <- struct{}{}:
		<-s.usageSlot
	case <-time.After(time.Second):
		t.Fatal("lost slot")
	}
	n := 0
	body, _ := s.compareFolders(t.Context(), q, func(ctx context.Context, p *os.File) (*os.File, error) {
		n++
		if n == 2 {
			if err := os.Rename(root+"/L", root+"/old"); err != nil {
				return nil, err
			}
			if err := os.Mkdir(root+"/L", 0700); err != nil {
				return nil, err
			}
		}
		return reopenPinned(ctx, p)
	})
	var out comparison
	if json.Unmarshal(body, &out) != nil || n != 2 || out.Reason != "changed" || out.Complete || out.Summary != nil || out.Differences != nil {
		t.Fatal(string(body))
	}
}

func TestCompareEncodedLimitAndDeadline(t *testing.T) {
	s, root := compareFixture(t)
	// Escaped names exceed the JSON budget before hitting the path or row cap.
	for i := 0; i < 200; i++ {
		compareFile(t, fmt.Sprintf("%s/L/%03d%s", root, i, strings.Repeat("&", 220)), "")
	}
	if got := comparisonBody(t, s, testCompare); got != `{"left":"L","right":"R","hidden":false,"mode":"content","complete":false,"reason":"limit"}` {
		t.Fatal(len(got))
	}
	ctx, cancel := context.WithDeadline(t.Context(), time.Now().Add(-time.Second))
	defer cancel()
	w := compareRequest(s, compareInternal+testCompare, func(r *http.Request) { *r = *r.WithContext(ctx) })
	if w.Code != 504 || strings.Contains(w.Body.String(), "summary") {
		t.Fatal(w.Code, w.Body.String())
	}
	// A timed-out worker can still hold the shared slot until it observes cancellation.
	select {
	case s.usageSlot <- struct{}{}:
		<-s.usageSlot
	case <-time.After(time.Second):
		t.Fatal("lost slot")
	}
}

func TestCompareNoOverBudgetRead(t *testing.T) {
	s, root := compareFixture(t)
	for _, dir := range []string{"L", "R"} {
		name := root + "/" + dir + "/a"
		compareFile(t, name, "")
		if err := os.Truncate(name, 64<<20+1); err != nil {
			t.Fatal(err)
		}
	}
	out := s.reviewTrees(t.Context(), compareQuery{"L", "R", false, "content"}, func(context.Context, *os.File) (*os.File, error) {
		t.Fatal("read before reserving pair")
		return nil, nil
	})
	if out.Reason != "limit" || out.Summary != nil || out.Differences != nil {
		t.Fatal(out)
	}
}
