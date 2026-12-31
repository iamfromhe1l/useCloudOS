package platform

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"golang.org/x/sys/unix"
	"usecloudos/backend/internal/registry"
	"usecloudos/backend/internal/registrytest"
)

func putPackage(t *testing.T, root string) string {
	t.Helper()
	app := filepath.Join(root, "example")
	dir := filepath.Join(app, "0.1.0")
	if os.MkdirAll(filepath.Join(dir, "assets"), 0700) != nil || os.Symlink("0.1.0", filepath.Join(app, "current")) != nil || os.WriteFile(filepath.Join(dir, "manifest.yaml"), []byte("test"), 0600) != nil || os.WriteFile(filepath.Join(dir, "assets", "private-name"), []byte("private-content"), 0000) != nil {
		t.Fatal("fixture")
	}
	return dir
}
func TestPackageSpace(t *testing.T) {
	root := t.TempDir()
	dir := putPackage(t, root)
	one := packageRow{ID: "example", Version: "0.1.0"}
	check := func(want int64) {
		t.Helper()
		items := []packageRow{one}
		measurePackages(t.Context(), root, items)
		got := items[0].Expanded
		if want < 0 && got != nil || want >= 0 && (got == nil || *got != want) {
			t.Fatalf("unexpected reading %v", got)
		}
	}
	watch, e := unix.InotifyInit1(unix.IN_NONBLOCK)
	if e != nil {
		t.Fatal(e)
	}
	defer unix.Close(watch)
	file := filepath.Join(dir, "assets", "private-name")
	if _, e = unix.InotifyAddWatch(watch, filepath.Join(dir, "assets"), unix.IN_ACCESS|unix.IN_OPEN|unix.IN_MODIFY); e != nil {
		t.Fatal(e)
	}
	check(19)
	// Directory enumeration is expected. A named event would mean a file was accessed.
	var buf [4096]byte
	n, _ := unix.Read(watch, buf[:])
	if n > 0 && strings.Contains(string(buf[:n]), "private-name") {
		t.Fatal("opened package file")
	}
	if currentPackage(t.Context(), root, one, &walkBudget{1, 4096}) != nil || currentPackage(t.Context(), root, one, &walkBudget{100, 1}) != nil {
		t.Fatal("partial result")
	}
	for _, makeNode := range []func(string) error{
		func(p string) error { return os.Link(file, p) }, func(p string) error { return os.Symlink(t.TempDir(), p) }, func(p string) error { return unix.Mkfifo(p, 0600) },
	} {
		p := filepath.Join(dir, "node")
		if e = makeNode(p); e != nil {
			t.Fatal(e)
		}
		check(-1)
		if e = os.Remove(p); e != nil {
			t.Fatal(e)
		}
	}
	if e = os.Remove(filepath.Join(root, "example", "current")); e != nil {
		t.Fatal(e)
	}
	check(-1)
}

func TestPackageSpaceProtected(t *testing.T) {
	withCandidateHTTP(t, func(h HTTP, exec func(string)) {
		root := t.TempDir()
		h.Manager.Root = root
		h.Manager.DataRoot = t.TempDir()
		dir := putPackage(t, root)
		row := registry.Application{Manifest: registrytest.Manifest(), InstallPath: dir, DataPath: filepath.Join(h.Manager.DataRoot, "example"), PackageBytes: 11}
		if err := h.Database.Save(t.Context(), row); err != nil {
			t.Fatal(err)
		}
		handler := h.Bind(http.NotFoundHandler())
		login := httptest.NewRequest("POST", h.Auth.Origin+"/api/v1/login", strings.NewReader(`{"username":"owner","password":"synthetic-test-only"}`))
		login.RemoteAddr = "192.0.2.157:1234"
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, login)
		cookies := rec.Result().Cookies()
		if len(cookies) != 1 {
			t.Fatal("login")
		}
		request := func(path string, session bool, want int) string {
			t.Helper()
			req := httptest.NewRequest("GET", h.Auth.Origin+path, nil)
			if session {
				req.AddCookie(cookies[0])
			}
			w := httptest.NewRecorder()
			handler.ServeHTTP(w, req)
			body := w.Body.String()
			if w.Code != want || w.Header().Get("Cache-Control") != "no-store" || strings.Contains(body, "private") || strings.Contains(body, root) || strings.Contains(body, "example") != (want == 200) || want == 200 && !strings.Contains(body, `"archiveBytes":11,"expandedBytes":19`) {
				t.Fatalf("status %d, body %s", w.Code, body)
			}
			return body
		}
		request(packageSpacePath, false, 401)
		request(packageSpacePath+"?path=other", true, 400)
		request(packageSpacePath, true, 200)
		// A SemVer is also the literal directory component of an installed release.
		other := row
		other.Manifest = registrytest.Manifest()
		other.Manifest.Backend.Socket = "extra.sock"
		other.Manifest.Metadata.ID = "extra"
		other.DataPath = filepath.Join(h.Manager.DataRoot, "extra")
		app := filepath.Join(root, "extra")
		saveVersion := func(v string) {
			t.Helper()
			other.Manifest.Metadata.Version = v
			other.InstallPath = filepath.Join(app, v)
			if err := h.Database.Save(t.Context(), other); err != nil {
				t.Fatal(err)
			}
		}
		long := "1.2.3+" + strings.Repeat("a", 249)
		saveVersion(long)
		if err := other.Manifest.Validate(); err != nil {
			t.Fatal(err)
		}
		if err := os.MkdirAll(other.InstallPath, 0700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(other.InstallPath, "manifest.yaml"), []byte("test"), 0600); err != nil {
			t.Fatal(err)
		}
		link := filepath.Join(app, "current")
		if err := os.Symlink(long, link); err != nil {
			t.Fatal(err)
		}
		if body := request(packageSpacePath, true, 200); !strings.Contains(body, long) || !strings.Contains(body, `"expandedBytes":4`) {
			t.Fatal(body)
		}
		if err := os.Remove(link); err != nil {
			t.Fatal(err)
		}
		if err := os.Symlink(long+"b", link); err != nil {
			t.Fatal(err)
		}
		if body := request(packageSpacePath, true, 200); !strings.Contains(body, `"expandedBytes":null`) {
			t.Fatal("accepted truncated current target")
		}
		saveVersion(long + "b")
		if body := request(packageSpacePath, true, 200); strings.Contains(body, long) || !strings.Contains(body, `"version":null`) || !strings.Contains(body, `"expandedBytes":null`) {
			t.Fatal(body)
		}
		for _, v := range []string{"1.2.3+bad..meta", "1.2.18446744073709551616", long + "..invalid", "1.2.3+" + strings.Repeat("a", 65536)} {
			saveVersion(v)
			request(packageSpacePath, true, 503)
		}
		exec("DELETE FROM installed_apps WHERE id='extra'")
		saved := row.DataPath
		row.DataPath = dir
		if err := h.Database.Save(t.Context(), row); err != nil {
			t.Fatal(err)
		}
		request(packageSpacePath, true, 503)
		row.DataPath = saved
		if err := h.Database.Save(t.Context(), row); err != nil {
			t.Fatal(err)
		}

		entered, release, done := make(chan struct{}), make(chan struct{}), make(chan struct{})
		handler = h.Auth.Protect(h.packageSpaceHandler(func(context.Context, string, []packageRow) { close(entered); <-release }))
		ctx, cancel := context.WithCancel(t.Context())
		defer cancel()
		req := httptest.NewRequestWithContext(ctx, "GET", h.Auth.Origin+packageSpacePath, nil)
		req.AddCookie(cookies[0])
		w := httptest.NewRecorder()
		go func() { defer close(done); handler.ServeHTTP(w, req) }()
		select {
		case <-entered:
		case <-done:
			t.Fatal("no worker")
		}
		cancel()
		<-done
		if w.Code != 504 || strings.Contains(w.Body.String(), "example") {
			t.Error("canceled observation")
		}
		func() { defer close(release); request(packageSpacePath, true, 429) }()

		simulate := func(sql string) {
			handler = h.Auth.Protect(h.packageSpaceHandler(func(ctx context.Context, root string, items []packageRow) {
				measurePackages(ctx, root, items)
				exec(sql)
			}))
		}
		simulate("UPDATE installed_apps SET updated_at=now()")
		request(packageSpacePath, true, 409)
		simulate("UPDATE users SET role='user' WHERE id='owner'")
		request(packageSpacePath, true, 403)
		request(packageSpacePath, true, 403)
		exec("UPDATE users SET role='admin' WHERE id='owner'")
		simulate("UPDATE sessions SET revoked_at=now()")
		request(packageSpacePath, true, 403)
		handler = h.Bind(http.NotFoundHandler())
		request(packageSpacePath, true, 401)
	})
}
