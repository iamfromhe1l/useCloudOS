package gateway

import (
	"crypto/sha256"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"usecloudos/backend/internal/auth"
	"usecloudos/backend/internal/database"
	"usecloudos/backend/internal/manifest"
	"usecloudos/backend/internal/registry"
)

func TestProtectedDuplicateInsights(t *testing.T) {
	protectedFilesCheck(t, filesCheck{public: duplicatePublic, private: duplicatePrivate}, duplicateURL, duplicateJSON, partialJSON)
}

func TestProtectedFolderCompare(t *testing.T) {
	protectedFilesCheck(t, filesCheck{public: folderComparePublic, private: folderComparePrivate}, folderURL, folderJSON, folderIncomplete)
}

func TestProtectedFilesIntegrity(t *testing.T) {
	protectedFilesCheck(t, filesCheck{public: integrityPublic, private: integrityPrivate}, integrityURL, privateDigest, "{}")
}

func protectedFilesCheck(t *testing.T, profile filesCheck, target, complete, partial string) {
	dsn := os.Getenv("USECLOUD_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("requires disposable PostgreSQL")
	}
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
	schema := fmt.Sprintf("duplicate_%d", time.Now().UnixNano())
	_, err = pool.Exec(ctx, "CREATE SCHEMA "+schema)
	must(err)
	defer func() { _, err := pool.Exec(ctx, "DROP SCHEMA "+schema+" CASCADE"); must(err) }()
	u, err := url.Parse(dsn)
	must(err)
	q := u.Query()
	q.Set("search_path", schema)
	u.RawQuery = q.Encode()
	db, err := database.Open(ctx, u.String())
	must(err)
	defer db.Pool.Close()
	exec := func(sql string, args ...any) { t.Helper(); _, err := db.Pool.Exec(ctx, sql, args...); must(err) }
	a := auth.Auth{Pool: db.Pool, Origin: "http://localhost"}
	exec("INSERT INTO users(id,username,password_hash,role) VALUES ('owner','owner','synthetic','admin'),('reader','reader','synthetic','user')")
	exec("INSERT INTO publisher_keys(key_id,publisher_id,publisher_name,public_key,trusted,source) VALUES ('fixture','sample','sample','synthetic',true,'test')")
	raw, err := os.ReadFile("../../../../apps/files/manifest/manifest.yaml")
	must(err)
	m, err := manifest.Parse(raw)
	must(err)
	if m.Backend == nil {
		t.Fatal("missing Files backend")
	}
	want := manifest.Route{Method: "GET", Path: profile.public, Permission: "storage.shared.read"}
	index := slices.Index(m.Backend.Routes, want)
	if permission, ok := m.RequiredPermission(want.Method, want.Path); index < 0 || !ok || permission != want.Permission {
		t.Fatal("missing or incorrect Files read route")
	}
	if _, ok := m.RequiredPermission("GET", profile.private); ok {
		t.Fatal("private route reachable by legacy gateway")
	}
	app := registry.Application{Manifest: m, Status: "running", Trust: "verified", Digest: "fixture", ContentDigest: "contents", PublisherKey: "fixture", Grants: []string{duplicateRead, "storage.shared.write"}, InstalledAt: time.Now(), UpdatedAt: time.Now()}
	if !profile.application(app) {
		t.Fatal("valid Files fixture denied")
	}
	missingRoute := app
	withoutRoute := *m.Backend
	withoutRoute.Routes = slices.Delete(slices.Clone(m.Backend.Routes), index, index+1)
	missingRoute.Manifest.Backend = &withoutRoute
	if profile.application(missingRoute) {
		t.Fatal("accepted Files manifest without expected read route")
	}
	for _, route := range []manifest.Route{
		{Method: "GET", Path: profile.private, Permission: duplicateRead},
		{Method: "GET", Path: profile.public, Permission: duplicateRead},
		{Method: "GET", Path: "/*", Permission: duplicateRead},
		{Method: "GET", Path: "/_internal/*", Permission: duplicateRead},
		{Method: "GET", Path: profile.public, Permission: "storage.shared.write"},
	} {
		bad := app
		backend := *app.Manifest.Backend
		backend.Routes = append(backend.Routes, route)
		bad.Manifest.Backend = &backend
		if profile.application(bad) {
			t.Fatal("ambiguous manifest")
		}
	}
	must(db.Save(ctx, app))
	root := t.TempDir()
	must(os.Mkdir(root+"/files", 0700))
	l, err := net.Listen("unix", filepath.Join(root, "files", "files.sock"))
	must(err)
	type stage struct {
		actor, mode    string
		ready, release chan struct{}
	}
	stages := make(chan stage, 1)
	mux := http.NewServeMux()
	mux.HandleFunc("GET "+profile.private, func(w http.ResponseWriter, r *http.Request) {
		var st stage
		select {
		case st = <-stages:
		default:
			t.Error("unexpected request")
			w.WriteHeader(500)
			return
		}
		if r.Method != "GET" || r.URL.Path != profile.private || r.URL.RawQuery != httptest.NewRequest("GET", target, nil).URL.Query().Encode() || len(r.Header.Values("X-Usecloud-User")) != 1 || r.Header.Get("X-Usecloud-User") != st.actor || len(r.Header.Values("X-Usecloud-Permissions")) != 1 || r.Header.Get("X-Usecloud-Permissions") != duplicateRead {
			t.Error("unexpected private request")
		}
		for _, k := range []string{"Cookie", "Authorization", "X-Usecloud-Role", "X-Usecloud-Family-Identity", "X-Spoof", "X-Forwarded-For"} {
			if r.Header.Get(k) != "" {
				t.Error(k)
			}
		}
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("X-Leak", "private")
		w.Header().Set("Set-Cookie", "private=1")
		switch st.mode {
		case "redirect":
			http.Redirect(w, r, "/private", 302)
			return
		case "large":
			w.Header().Set("Content-Length", strconv.Itoa(duplicateMaxBody+1))
			w.WriteHeader(200)
			return
		case "bad":
			_, _ = w.Write([]byte(`{"digest":"private"}`))
			return
		case "stale":
			http.Error(w, "private", 409)
			return
		case "oversize":
			http.Error(w, "private", 413)
			return
		case "busy":
			http.Error(w, "private", 429)
			return
		case "early":
			w.WriteHeader(103)
		case "partial":
			_, _ = w.Write([]byte(partial))
			return
		case "trailer":
			w.Header().Set("Trailer", "X-Leak")
			w.(http.Flusher).Flush()
			_, _ = w.Write([]byte(complete))
			w.Header().Set("X-Leak", "late")
			return
		case "stream":
			w.(http.Flusher).Flush()
			_, _ = w.Write([]byte(strings.Repeat("a", duplicateMaxBody+1)))
			return
		case "timeout":
			http.Error(w, "private", 504)
			return
		case "old":
			http.NotFound(w, r)
			return
		case "encoded":
			w.Header().Set("Content-Encoding", "identity")
		case "partial-status":
			w.WriteHeader(206)
		case "range":
			w.Header().Set("Content-Range", "bytes 0-1/2")
		case "wrong-type":
			w.Header().Set("Content-Type", "text/plain")
		case "wrong-scope":
			_, _ = w.Write([]byte(strings.Replace(complete, "Photos", "private", 1)))
			return
		case "truncated":
			w.Header().Set("Content-Length", strconv.Itoa(len(complete)+1))
			_, _ = w.Write([]byte(complete))
			return
		case "actual":
			_, _ = w.Write([]byte(strings.Replace(complete, `"size":12,"paths":["Photos/a","Photos/b"]`, `"paths":["Photos/a","Photos/b"],"size":12`, 1)))
			return
		case "chunked":
			w.(http.Flusher).Flush()
			_, _ = w.Write([]byte(complete))
			return
		}
		w.Header().Set("Content-Length", strconv.Itoa(len(complete)))
		_, _ = w.Write([]byte(complete[:20]))
		w.(http.Flusher).Flush()
		close(st.ready)
		select {
		case <-st.release:
		case <-r.Context().Done():
			return
		case <-time.After(5 * time.Second):
			return
		}
		_, _ = w.Write([]byte(complete[20:]))
	})
	server := http.Server{Handler: mux}
	go server.Serve(l)
	defer server.Close()
	g := Gateway{Repository: db, FilesDB: db, SocketRoot: root, KeyAllowed: db.KeyAllowed}
	request := func(h http.Handler, route, token string) *httptest.ResponseRecorder {
		r := httptest.NewRequest("GET", "http://localhost"+route, nil)
		r.RemoteAddr = "127.0.0.1:12345"
		if token != "" {
			r.AddCookie(&http.Cookie{Name: "usecloud_session", Value: token})
		}
		for _, k := range []string{"Authorization", "X-Usecloud-User", "X-Usecloud-Role", "X-Usecloud-Family-Identity", "X-Usecloud-Permissions", "X-Spoof", "X-Forwarded-For"} {
			r.Header.Set(k, "forged")
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	check := func(t *testing.T, w *httptest.ResponseRecorder, status int, body string) {
		t.Helper()
		if profile.public == integrityPublic {
			if status == 200 {
				body = publicDigest
			} else if strings.Contains(w.Body.String(), syntheticDigest) || strings.Contains(w.Body.String(), "sha256") {
				t.Fatal("digest disclosed")
			}
		}
		if w.Code != status || w.Header().Get("X-Leak") != "" || w.Header().Get("Set-Cookie") != "" || w.Header().Get("Location") != "" || status != 401 && w.Header().Get("Cache-Control") != "no-store" || status == 200 && w.Body.String() != body || status != 200 && (strings.Contains(w.Body.String(), "Photos") || strings.Contains(w.Body.String(), "private") || strings.Contains(w.Body.String(), "groups") || strings.Contains(w.Body.String(), "differences") || strings.Contains(w.Body.String(), "summary")) {
			t.Fatalf("unexpected response %d want %d or disclosure", w.Code, status)
		}
	}
	token := strings.Repeat("a", 64)
	login := func(actor string) {
		exec("DELETE FROM sessions")
		exec("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES ($1,$2,now()+interval '1 hour')", fmt.Sprintf("%x", sha256.Sum256([]byte(token))), actor)
	}
	login("reader")
	// A legacy gateway passes the manifest path through unchanged.
	// This private-only service must not respond to that path.
	old := httptest.NewRecorder()
	mux.ServeHTTP(old, httptest.NewRequest("GET", profile.public+"?"+httptest.NewRequest("GET", target, nil).URL.RawQuery, nil))
	if old.Code != 404 {
		t.Fatal("legacy public path disclosed results")
	}
	missing := g
	missing.FilesDB = nil
	check(t, request(a.Protect(missing), target, token), 403, "")
	check(t, request(g, target, token), 403, "")
	exec("UPDATE publisher_keys SET trusted=false")
	check(t, request(a.Protect(g), target, token), 403, "")
	exec("UPDATE publisher_keys SET trusted=true")
	exec("UPDATE app_permissions SET granted=false WHERE permission='storage.shared.read'")
	check(t, request(a.Protect(g), target, token), 403, "")
	exec("UPDATE app_permissions SET granted=true WHERE permission='storage.shared.read'")
	check(t, request(a.Protect(g), target, ""), 401, "")
	dev := a
	dev.Development = true
	check(t, request(dev.Protect(g), target, token), 403, "")
	check(t, request(a.Protect(g), "/api/apps/files"+profile.private, token), 403, "")
	check(t, request(a.Protect(g), target+"&role=admin", token), 400, "")
	other, err := pgxpool.New(ctx, u.String())
	must(err)
	defer other.Close()
	foreign := g
	foreign.FilesDB = &database.Database{Pool: other}
	check(t, request(a.Protect(foreign), target, token), 403, "")
	type responseCase struct {
		mode string
		code int
	}
	responses := []responseCase{{"ok", 200}, {"redirect", 503}, {"large", 503}, {"bad", 503}, {"busy", 429}, {"early", 503}, {"stream", 503}, {"trailer", 503}, {"chunked", 200}}
	if profile.public == integrityPublic {
		responses = append(responses, responseCase{"partial", 503}, responseCase{"stale", 409}, responseCase{"oversize", 413})
		check(t, request(a.Protect(g), "/api/apps/files/_internal/integrity", token), 403, "")
	} else {
		responses = append(responses, responseCase{"partial", 200})
	}
	if profile.public == folderComparePublic || profile.public == integrityPublic {
		responses = append(responses, responseCase{"timeout", 504}, responseCase{"old", 503}, responseCase{"encoded", 503}, responseCase{"range", 503}, responseCase{"partial-status", 503}, responseCase{"wrong-type", 503}, responseCase{"wrong-scope", 503}, responseCase{"truncated", 503})
		if profile.public == folderComparePublic {
			check(t, request(a.Protect(g), "/api/apps/files/_internal%2Ffolder-compare", token), 403, "")
			check(t, request(a.Protect(g), "/api/apps/files/%66older-compare?left=A&right=B&hidden=0&mode=content", token), 400, "")
		}
	} else {
		responses = append(responses, responseCase{"actual", 200})
	}
	for _, tc := range responses {
		t.Run(tc.mode, func(t *testing.T) {
			st := stage{"reader", tc.mode, make(chan struct{}), make(chan struct{})}
			close(st.release)
			stages <- st
			body := complete
			if tc.mode == "partial" {
				body = partial
			}
			check(t, request(a.Protect(g), target, token), tc.code, body)
		})
	}
	for _, tc := range []struct{ name, sql string }{
		{"admin", ""},
		{"revoke", "UPDATE sessions SET revoked_at=now()"},
		{"replace", "UPDATE sessions SET generation=gen_random_uuid()"},
		{"expired", "UPDATE sessions SET expires_at=now()"},
		{"idle", "UPDATE sessions SET last_seen_at=now()-interval '13 hours'"},
		{"role", "UPDATE users SET role='admin' WHERE id='reader'"},
		{"subject", "UPDATE users SET family_subject=gen_random_uuid() WHERE id='reader'"},
		{"disabled", "UPDATE users SET disabled_at=now() WHERE id='reader'"},
		{"trust", "UPDATE publisher_keys SET trusted=false"},
		{"revoked-key", "UPDATE publisher_keys SET revoked_at=now()"},
		{"grant", "UPDATE app_permissions SET granted=false WHERE permission='storage.shared.read'"},
		{"regrant", "UPDATE app_permissions SET granted=false;UPDATE app_permissions SET granted=true"},
		{"record", "UPDATE installed_apps SET record=jsonb_set(record,'{grants}','[]')"},
		{"version", "UPDATE installed_apps SET record=jsonb_set(record,'{manifest,metadata,version}','\"2.0.0\"')"},
		{"reinstall", "UPDATE installed_apps SET record=record"},
		{"rename", "UPDATE users SET username='another' WHERE id='reader'"},
		{"manifest", "UPDATE installed_apps SET record=jsonb_set(record,'{manifest,backend,routes}','[]')"},
		{"digest", "UPDATE installed_apps SET record=jsonb_set(record,'{digest}','\"changed\"')"},
		{"stopped", "UPDATE installed_apps SET record=jsonb_set(record,'{status}','\"stopped\"')"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			actor := "reader"
			code := 403
			if tc.sql == "" {
				actor = "owner"
				code = 200
			}
			login(actor)
			st := stage{actor, "ok", make(chan struct{}), make(chan struct{})}
			stages <- st
			done := make(chan *httptest.ResponseRecorder, 1)
			go func() { done <- request(a.Protect(g), target, token) }()
			select {
			case <-st.ready:
			case <-time.After(4 * time.Second):
				t.Fatal("did not reach staged body")
			}
			if tc.sql != "" {
				exec(tc.sql)
			}
			close(st.release)
			check(t, <-done, code, complete)
			exec("UPDATE users SET username='reader',disabled_at=NULL,role='user' WHERE id='reader';UPDATE publisher_keys SET trusted=true,revoked_at=NULL")
			must(db.Save(ctx, app))
		})
	}
}
