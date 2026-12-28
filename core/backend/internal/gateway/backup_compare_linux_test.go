package gateway

import (
	"context"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"usecloudos/backend/internal/auth"
	"usecloudos/backend/internal/database"
	"usecloudos/backend/internal/manifest"
	"usecloudos/backend/internal/registry"
	"usecloudos/backend/internal/registrytest"
)

const compareRevision = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
const compareURL = "/api/apps/backup/restore?compare=1&browse=1&source=docs&plan=default&snapshot=snap&revision=" + compareRevision
const compareJSON = `{"entries":[{"name":"private","directory":false,"size":2}],"comparison":{"plan":"default","snapshot":"snap","source":"docs","revision":"` + compareRevision + `","folder":"","after":"","files":[{"name":"private","status":"same_size","currentSize":2}]}}`

func TestBackupComparisonBoundary(t *testing.T) {
	request := func(suffix string) *http.Request { return httptest.NewRequest("GET", compareURL+suffix, nil) }
	if !validComparisonQuery(request("")) || !validComparisonBody([]byte(compareJSON), request("").URL.Query()) {
		t.Fatal("valid comparison denied")
	}
	for _, suffix := range []string{"&trial=1", "&file=x", "&copy=entry", "&pick=x", "&browse=1", "&%63ompare=1", "&folder=../x", "&source=y", "&unknown=x", "&after=x/y", "&path=%zz"} {
		if validComparisonQuery(request(suffix)) {
			t.Fatal(suffix)
		}
	}
	for _, body := range []string{"{}", compareJSON + "x", strings.Replace(compareJSON, "snap\"", "other\"", 1), strings.Replace(compareJSON, "same_size", "size_changed", 1), strings.Replace(compareJSON, "{\"entries\"", "{\"entries\":[],\"entries\"", 1)} {
		if validComparisonBody([]byte(body), request("").URL.Query()) {
			t.Fatal("invalid response accepted")
		}
	}
	// The Core contract job supplies its own disposable PostgreSQL instance.
	if dsn := os.Getenv("USECLOUD_TEST_DATABASE_URL"); dsn != "" {
		t.Run("protected", func(t *testing.T) { protectedComparison(t, dsn) })
	}
}

func protectedComparison(t *testing.T, dsn string) {
	ctx := t.Context()
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	pool, err := pgxpool.New(ctx, dsn)
	must(err)
	defer pool.Close()
	schema := fmt.Sprintf("compare_%d", time.Now().UnixNano())
	_, err = pool.Exec(ctx, "CREATE SCHEMA "+schema)
	must(err)
	defer func() { _, err := pool.Exec(ctx, "DROP SCHEMA "+schema+" CASCADE"); must(err) }()
	u, err := url.Parse(dsn)
	must(err)
	query := u.Query()
	query.Set("search_path", schema)
	u.RawQuery = query.Encode()
	db, err := database.Open(ctx, u.String())
	must(err)
	defer db.Pool.Close()
	a := auth.Auth{Pool: db.Pool, Origin: "http://localhost"}
	must(a.Bootstrap(ctx, "synthetic-only"))
	login := func(old *http.Cookie) *http.Cookie {
		r := httptest.NewRequest("POST", "http://localhost/", strings.NewReader(`{"username":"owner","password":"synthetic-only"}`))
		if old != nil {
			r.AddCookie(old)
		}
		w := httptest.NewRecorder()
		a.Login(w, r)
		if w.Code != 200 {
			t.Fatal("login", w.Code)
		}
		return w.Result().Cookies()[0]
	}
	cookie := login(nil)
	raw, err := os.ReadFile("../../../../apps/backup/manifest/manifest.yaml")
	must(err)
	m, err := manifest.Parse(raw)
	must(err)
	repo := registrytest.New()
	app := registry.Application{Manifest: m, Status: "running", Grants: []string{"storage.shared.read", "background.run"}, InstalledAt: time.Now(), UpdatedAt: time.Now(), Digest: "fixture", PublisherKey: "fixture", Trust: "verified"}
	must(repo.Save(ctx, app))
	root := t.TempDir()
	must(os.Mkdir(root+"/backup", 0700))
	listener, err := net.Listen("unix", filepath.Join(root, "backup", "backup.sock"))
	must(err)
	type stage struct {
		ready, release chan struct{}
		mode           string
	}
	stages := make(chan stage, 1)
	srv := http.Server{Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/restore" {
			w.WriteHeader(204)
			return
		}
		if r.URL.Path != compareInternal || r.Header.Get("Cookie") != "" || r.Header.Get("X-Usecloud-User") != "owner" || r.Header.Get("X-Usecloud-Permissions") != "storage.shared.read,background.run" || r.Header.Get("X-Spoof") != "" {
			t.Error("invalid rewritten request")
		}
		var st stage
		select {
		case st = <-stages:
		default:
			t.Error("unexpected staging")
			w.WriteHeader(500)
			return
		}
		close(st.ready)
		select {
		case <-st.release:
		case <-r.Context().Done():
			return
		case <-time.After(5 * time.Second):
			return
		}
		w.Header().Set("X-Leak", "private")
		w.Header().Set("Content-Type", "application/json")
		switch st.mode {
		case "old":
			http.NotFound(w, r)
			return
		case "redirect":
			http.Redirect(w, r, "/private", 302)
			return
		case "early":
			w.WriteHeader(103)
		case "trailer":
			w.Header().Set("Trailer", "X-Leak")
		case "stream":
			w.(http.Flusher).Flush()
		case "oversize":
			w.Header().Set("Content-Length", strconv.Itoa(maxComparisonBody+1))
			w.WriteHeader(200)
			return
		case "malformed":
			_, _ = w.Write([]byte("{}"))
			return
		}
		_, _ = w.Write([]byte(compareJSON))
	})}
	go srv.Serve(listener)
	defer srv.Close()
	g := Gateway{SocketRoot: root, Repository: repo, CompareSession: a.CurrentAdminSessionDeadline, KeyAllowed: func(context.Context, string) bool { return true }, ComparePublisher: func(context.Context, string) bool { return true }}
	do := func(handler http.Handler, route string, c *http.Cookie) *httptest.ResponseRecorder {
		r := httptest.NewRequest("GET", "http://localhost"+route, nil)
		r.AddCookie(c)
		r.Header.Set("X-Usecloud-User", "forged")
		r.Header.Set("X-Usecloud-Permissions", "storage.shared.write")
		r.Header.Set("X-Spoof", "private")
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		return w
	}
	check := func(w *httptest.ResponseRecorder, want int) {
		t.Helper()
		if w.Code != want || w.Header().Get("X-Leak") != "" && want != 204 || want == 200 && w.Body.String() != compareJSON || want >= 400 && (strings.Contains(w.Body.String(), "private") || strings.Contains(w.Body.String(), "entries")) {
			t.Fatalf("response %d want %d or leaked metadata", w.Code, want)
		}
	}
	check(do(a.Protect(g), "/api/apps/backup"+compareInternal, cookie), 403)
	check(do(a.Protect(g), "/api/apps/backup/restore?browse=1", cookie), 204)
	check(do(a.Protect(g), "/api/apps/backup/restore?compare=%zz&browse=1", cookie), 400)
	check(do(a.Protect(g), compareURL+"&trial=1", cookie), 400)
	check(do(a.Protect(g), compareURL+"&compare=1", cookie), 400)
	unverified := g
	unverified.CompareSession = nil
	check(do(a.Protect(unverified), compareURL, cookie), 403)
	untrusted := g
	untrusted.ComparePublisher = func(context.Context, string) bool { return false }
	check(do(a.Protect(untrusted), compareURL, cookie), 403)
	for _, mode := range []string{"ok", "old", "redirect", "early", "stream", "trailer", "oversize", "malformed", "read", "run", "reinstall", "publisher", "revision", "repository", "role", "expired", "rotate", "logout", "db"} {
		t.Run(mode, func(t *testing.T) {
			must(repo.Save(ctx, app))
			st := stage{make(chan struct{}), make(chan struct{}), mode}
			stages <- st
			done := make(chan *httptest.ResponseRecorder, 1)
			go func(c *http.Cookie) { done <- do(a.Protect(g), compareURL, c) }(cookie)
			select {
			case <-st.ready:
			case w := <-done:
				t.Fatalf("rejected before staging: %d", w.Code)
			case <-time.After(5 * time.Second):
				t.Fatal("no staging")
			}
			changed := app
			want := 403
			exec := func(sql string) { _, err := db.Pool.Exec(ctx, sql); must(err) }
			switch mode {
			case "ok":
				want = 200
			case "old":
				want = 404
			case "redirect", "early", "stream", "trailer", "oversize", "malformed":
				want = 503
			case "read":
				changed.Grants = []string{"background.run"}
			case "run":
				changed.Grants = []string{"storage.shared.read"}
			case "reinstall":
				changed.InstalledAt = changed.InstalledAt.Add(time.Second)
			case "publisher":
				changed.PublisherRevoked = true
			case "revision":
				changed.UpdatedAt = changed.UpdatedAt.Add(time.Second)
			case "repository":
				must(repo.Delete(ctx, "backup"))
			case "role":
				exec("UPDATE users SET role='user'")
			case "expired":
				exec("UPDATE sessions SET expires_at=now()")
			case "rotate":
				cookie = login(cookie)
			case "logout":
				r := httptest.NewRequest("POST", "http://localhost/", nil)
				r.AddCookie(cookie)
				w := httptest.NewRecorder()
				a.Logout(w, r)
				if w.Code != 204 {
					t.Fatal("logout")
				}
			case "db":
				db.Pool.Close()
			}
			if mode != "repository" {
				must(repo.Save(ctx, changed))
			}
			close(st.release)
			check(<-done, want)
			switch mode {
			case "role":
				exec("UPDATE users SET role='admin'")
			case "expired":
				exec("UPDATE sessions SET expires_at=now()+interval '1 hour'")
			case "logout":
				cookie = login(nil)
			}
		})
	}
}
