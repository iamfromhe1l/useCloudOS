//go:build linux

package platform

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"usecloudos/backend/internal/appmanager"
	"usecloudos/backend/internal/apppackage/upstreamlock"
	"usecloudos/backend/internal/auth"
	"usecloudos/backend/internal/database"
)

func TestJellyfinCandidateHTTP(t *testing.T) {
	for _, accept := range []string{"application/json", `application/json; profile="jellyfin-build-v1"`} {
		t.Run(accept, func(t *testing.T) { testJellyfinHTTP(t, accept) })
	}
}

func withCandidateHTTP(t *testing.T, run func(HTTP, func(string))) {
	t.Helper()
	dsn := os.Getenv("USECLOUD_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("requires disposable PostgreSQL")
	}
	ctx := t.Context()
	root, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal("pool")
	}
	defer root.Close()
	schema := fmt.Sprintf("candidate_%d", time.Now().UnixNano())
	if _, err = root.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		t.Fatal("schema")
	}
	defer func() {
		if _, err := root.Exec(ctx, "DROP SCHEMA "+schema+" CASCADE"); err != nil {
			t.Error("cleanup")
		}
	}()
	u, err := url.Parse(dsn)
	if err != nil {
		t.Fatal("dsn")
	}
	q := u.Query()
	q.Set("search_path", schema)
	u.RawQuery = q.Encode()
	db, err := database.Open(ctx, u.String())
	if err != nil {
		t.Fatal("migrate")
	}
	defer db.Pool.Close()
	exec := func(sql string) {
		t.Helper()
		if _, err := db.Pool.Exec(ctx, sql); err != nil {
			t.Fatal("fixture SQL")
		}
	}
	const origin = "https://localhost"
	a := auth.Auth{Pool: db.Pool, Origin: origin, SecureCookie: true}
	if a.Bootstrap(ctx, "synthetic-test-only") != nil {
		t.Fatal("bootstrap")
	}
	h := HTTP{Manager: &appmanager.Manager{Repository: db}, Database: db, Auth: a}
	run(h, exec)
}

func testJellyfinHTTP(t *testing.T, accept string) {
	withCandidateHTTP(t, func(h HTTP, exec func(string)) {
		testJellyfinSession(t, accept, h, exec)
	})
}

func testJellyfinSession(t *testing.T, accept string, h HTTP, exec func(string)) {
	ctx, db, a, origin := t.Context(), h.Database, h.Auth, h.Auth.Origin
	var handler http.Handler = h.Bind(http.NotFoundHandler())
	var cookie *http.Cookie
	login := func() {
		req := httptest.NewRequest("POST", origin+"/api/v1/login", strings.NewReader(`{"username":"owner","password":"synthetic-test-only"}`))
		req.Header.Set("Origin", origin)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		if len(rec.Result().Cookies()) != 1 {
			t.Fatal("login", rec.Code)
		}
		cookie = rec.Result().Cookies()[0]
	}
	request := func(method, path, body string, want int) string {
		t.Helper()
		req := httptest.NewRequest(method, origin+path, strings.NewReader(body))
		req.Header.Set("Origin", origin)
		req.Header.Set("Accept", accept)
		req.Header.Set("X-Usecloud-Role", "admin")
		if cookie != nil {
			req.AddCookie(cookie)
		}
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		if rec.Code != want {
			t.Fatalf("%s %s got %d want %d", method, path, rec.Code, want)
		}
		out := rec.Body.String()
		if want != 200 && (strings.Contains(out, "ghcr.io") || strings.Contains(out, "projectBuild")) {
			t.Fatal("metadata leak")
		}
		if want == 200 && rec.Header().Get("Cache-Control") != "no-store" {
			t.Fatal("cacheable")
		}
		return out
	}
	get := func(status int) string { return request("GET", jellyfinPath, "", status) }
	get(401)
	login()
	raw := get(200)
	var result map[string]any
	if json.Unmarshal([]byte(raw), &result) != nil {
		t.Fatal("bad JSON")
	}
	expected, _ := upstreamlock.JellyfinSnapshot()
	b, _ := json.Marshal(expected)
	var metadata any
	if json.Unmarshal(b, &metadata) != nil {
		t.Fatal("invalid metadata")
	}
	want := map[string]any{
		"metadata": metadata, "digest": "metadata-match-only", "provenance": "unproven", "snapshotRevision": "6ec0152edcc4abab40d8bd8997f9e7797fe01d29", "committedAt": "2026-12-28T13:32:57Z",
		"package": nil, "approval": "none", "installation": "blocked", "placement": "unknown", "runtime": "unknown", "backup": "unknown", "network": "unknown",
		"proposed": map[string]any{"/config": "retained", "/cache": "separate", "/media": "read-only", "lan": "default-off"},
	}
	if accept != "application/json" {
		pins := upstreamlock.JellyfinBuildSources()
		want["projectBuild"] = map[string]any{
			"candidate": pins.Candidate, "platform": pins.Platform, "server": pins.Server, "web": pins.Web, "packaging": pins.Packaging, "dockerfile": pins.Dockerfile,
			"status": "HOLD", "publisher": nil, "outputDigest": nil, "package": nil, "installation": "blocked", "provenance": "unproven",
			"blockers": []any{"WebBase", "ServerBase", "RuntimeBase", "Node", "NPM", "Dotnet", "FFmpeg", "Recipe", "Toolchain", "NPMLock", "NPMClosure", "NuGetClosure", "APTSnapshot", "APTClosure", "AdditionalDownloads", "independentLock"},
		}
		accept = "application/json; profile=unsupported"
		if get(200) == raw {
			t.Fatal("unexpected profile upgrade")
		}
		accept = jellyfinBuildProfile
		handler = a.Protect(h.jellyfinEvidence(func() (upstreamlock.JellyfinMetadata, bool) {
			m, ok := upstreamlock.JellyfinSnapshot()
			m.Platform = "linux/arm64"
			return m, ok
		}))
		get(503)
		handler = h.Bind(http.NotFoundHandler())
	}
	if !reflect.DeepEqual(result, want) {
		t.Fatal("unexpected public contract")
	}
	request("POST", jellyfinPath, "{}", 405)
	request("HEAD", jellyfinPath, "", 405)
	request("GET", jellyfinPath+"?tag=latest", "", 400)
	request("GET", jellyfinPath, "{}", 400)
	request("GET", jellyfinPath+"/install", "", 404)
	request("GET", "/api/v1/store/candidates/other", "", 404)
	exec("UPDATE users SET role='user'")
	get(403)
	exec("UPDATE users SET role='admin'")
	// Interleave a deterministic change between the two proofs on the real pool.
	interleave := func(sql string) {
		handler = a.Protect(h.jellyfinEvidence(func() (upstreamlock.JellyfinMetadata, bool) {
			if sql == "" {
				return upstreamlock.JellyfinMetadata{}, false
			}
			exec(sql)
			return upstreamlock.JellyfinSnapshot()
		}))
	}
	interleave("")
	if get(503) != "{\"status\":\"unconfirmed\"}\n" {
		t.Fatal("error disclosure")
	}
	for _, sql := range []string{"UPDATE sessions SET generation=gen_random_uuid()", "UPDATE users SET role='user'", "UPDATE sessions SET revoked_at=now()"} {
		interleave(sql)
		get(403)
		exec("UPDATE users SET role='admin'")
	}
	handler = h.Bind(http.NotFoundHandler())
	get(401)
	login()
	interleave("UPDATE sessions SET expires_at=now() WHERE revoked_at IS NULL")
	get(403)
	handler = h.Bind(http.NotFoundHandler())
	get(401)
	for _, table := range []string{"trusted_release_pins", "installed_apps", "jobs"} {
		var count int
		if err := db.Pool.QueryRow(ctx, "SELECT count(*) FROM "+table).Scan(&count); err != nil || count != 0 {
			t.Fatal("unexpected side effect", table)
		}
	}
}
