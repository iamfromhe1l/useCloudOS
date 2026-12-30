package files

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"testing"
	"time"

	"golang.org/x/sys/unix"
)

func integrityInput(t *testing.T, root string) integritySelection {
	t.Helper()
	st, err := os.Stat(root + "/a")
	if err != nil {
		t.Fatal(err)
	}
	return integritySelection{"p/a", st.Size(), st.ModTime().UTC()}
}
func integrityRequest(in integritySelection) *http.Request {
	q := url.Values{"path": {in.name}, "size": {fmt.Sprint(in.size)}, "modifiedAt": {in.modified.Format(time.RFC3339Nano)}, "hidden": {"0"}}
	r := httptest.NewRequest("GET", integrityInternal+"?"+q.Encode(), nil)
	r.Header.Set("X-Usecloud-User", "reader")
	r.Header.Set("X-Usecloud-Permissions", "storage.shared.read")
	return r
}
func TestIntegrityHandler(t *testing.T) {
	s, root := duplicateFixture(t)
	h := s.Handler()
	check := func(r *http.Request, status int, content string) {
		t.Helper()
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != status || w.Header().Get("Content-Disposition") != "" {
			t.Fatalf("want %d got %d", status, w.Code)
		}
		if status != 200 {
			if strings.Contains(w.Body.String(), "sha256") || strings.Contains(w.Body.String(), "marker") {
				t.Fatal("disclosure")
			}
			return
		}
		expected, _ := json.Marshal(map[string]string{"selection": r.URL.Query().Encode(), "sha256": fmt.Sprintf("%x", sha256.Sum256([]byte(content)))})
		if w.Body.String() != string(expected) || w.Header().Get("Cache-Control") != "no-store" {
			t.Fatal("wrong digest or wire")
		}
	}
	in := integrityInput(t, root)
	req := func() *http.Request { return integrityRequest(in) }
	check(req(), 200, "marker")
	if integrityInput(t, root) != in {
		t.Fatal("file changed")
	}
	legacy := req()
	legacy.URL.Path = "/integrity"
	check(legacy, 404, "")
	for _, key := range []string{"X-Usecloud-User", "X-Usecloud-Family-Identity", "X-Usecloud-Permissions"} {
		r := req()
		r.Header.Add(key, "spoof")
		check(r, 403, "")
	}
	for _, key := range []string{"If-Match", "Range", "Upgrade", "Trailer", "Expect"} {
		r := req()
		r.Header.Add(key, "")
		check(r, 400, "")
	}
	for _, extra := range []string{"&expected=x", "&path=p/a", "&hidden=1"} {
		r := req()
		r.URL.RawQuery += extra
		check(r, 400, "")
	}
	for _, name := range []string{"../a", "p/.hidden", "p/.upload-private", "p//a", "", "/p/a", "p/../a", "p/\n"} {
		v := in
		v.name = name
		check(integrityRequest(v), 400, "")
	}
	v := in
	v.size++
	check(integrityRequest(v), 409, "")
	v.size = integrityLimit + 1
	check(integrityRequest(v), 413, "")
	v = in
	v.modified = v.modified.Add(time.Nanosecond)
	check(integrityRequest(v), 409, "")
	if err := os.Symlink("a", root+"/link"); err != nil {
		t.Fatal(err)
	}
	if err := unix.Mkfifo(root+"/fifo", 0600); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"link", "fifo", "sub", "missing"} {
		v := in
		v.name = "p/" + name
		check(integrityRequest(v), 409, "")
	}
	if err := os.Link(root+"/a", root+"/alias"); err != nil {
		t.Fatal(err)
	}
	check(req(), 409, "")
	if err := os.WriteFile(root+"/empty", nil, 0600); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{".hidden", "empty"} {
		st, err := os.Stat(root + "/" + name)
		if err != nil {
			t.Fatal(err)
		}
		r := integrityRequest(integritySelection{"p/" + name, st.Size(), st.ModTime()})
		r.URL.RawQuery = strings.Replace(r.URL.RawQuery, "hidden=0", "hidden=1", 1)
		data := "marker"
		if name == "empty" {
			data = ""
		}
		check(r, 200, data)
	}
}

func TestIntegrityChangedDuringRead(t *testing.T) {
	for _, kind := range []string{"replace", "parent", "link", "edit", "short", "descriptor"} {
		t.Run(kind, func(t *testing.T) {
			s, root := duplicateFixture(t)
			in := integrityInput(t, root)
			called := false
			digest := s.hashSelected(t.Context(), in, func(ctx context.Context, f *os.File) (*os.File, error) {
				called = true
				name := root + "/a"
				must := func(err error) {
					if err != nil {
						t.Fatal(err)
					}
				}
				switch kind {
				case "replace":
					must(os.Rename(name, name+".old"))
					must(os.WriteFile(name, []byte("marker"), 0600))
					must(os.Chtimes(name, in.modified, in.modified))
				case "parent":
					must(os.Rename(root, root+".old"))
					must(os.Mkdir(root, 0700))
					must(os.WriteFile(name, []byte("marker"), 0600))
				case "link":
					must(os.Link(name, name+".link"))
				case "edit":
					must(os.WriteFile(name, []byte("edited"), 0600))
					must(os.Chtimes(name, in.modified, in.modified))
				case "short":
					must(os.Truncate(name, 1))
				case "descriptor":
					return os.Open(root + "/sub/b")
				}
				return reopenPinned(ctx, f)
			})
			if digest != "" || !called {
				t.Fatal("expected failed read")
			}
		})
	}
}
func TestIntegrityCancellationHoldsSlot(t *testing.T) {
	s, root := duplicateFixture(t)
	in := integrityInput(t, root)
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	entered, release := make(chan struct{}), make(chan struct{})
	defer close(release)
	done := make(chan string, 1)
	go func() {
		d, _ := s.checkIntegrity(ctx, in, func(ctx context.Context, f *os.File) (*os.File, error) {
			close(entered)
			<-release
			return nil, ctx.Err()
		})
		done <- d
	}()
	select {
	case <-entered:
	case <-time.After(time.Second):
		t.Fatal("not reached")
	}
	cancel()
	if <-done != "" {
		t.Fatal("cancelled digest")
	}
	w := httptest.NewRecorder()
	s.Handler().ServeHTTP(w, integrityRequest(in))
	if w.Code != 429 {
		t.Fatal("slot released early")
	}
	release <- struct{}{}
	select {
	case s.usageSlot <- struct{}{}:
		<-s.usageSlot
	case <-time.After(time.Second):
		t.Fatal("slot leaked")
	}
}

func TestIntegrityReadBudget(t *testing.T) {
	s, root := duplicateFixture(t)
	if err := os.Truncate(root+"/a", integrityLimit); err != nil {
		t.Fatal(err)
	}
	in := integrityInput(t, root)
	if len(s.hashSelected(t.Context(), in, reopenPinned)) != 64 {
		t.Fatal("boundary denied")
	}
	if err := os.Truncate(root+"/a", integrityLimit+1); err != nil {
		t.Fatal(err)
	}
	deny := func(context.Context, *os.File) (*os.File, error) { t.Fatal("oversize content opened"); return nil, nil }
	for _, v := range []integritySelection{in, integrityInput(t, root)} {
		if s.hashSelected(t.Context(), v, deny) != "" {
			t.Fatal("oversize digest")
		}
	}
}
