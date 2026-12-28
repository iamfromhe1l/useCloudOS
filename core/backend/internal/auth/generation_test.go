package auth

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"usecloudos/backend/internal/database"
	"usecloudos/backend/migrations"
)

func denied(t *testing.T, a Auth, ctx context.Context) {
	t.Helper()
	if g, ok := a.CurrentAdminSession(ctx); ok || g != (SessionGeneration{}) {
		t.Fatal("session unexpectedly confirmed")
	}
}

func TestSessionGenerationPrivate(t *testing.T) {
	g := SessionGeneration{[16]byte{42}}
	b, err := json.Marshal(g)
	if err != nil || string(b) != "{}" || fmt.Sprintf("%#v", g) != "[session generation]" {
		t.Fatal("generation exposed")
	}
	a := Auth{Development: true}
	req := httptest.NewRequest("GET", "http://localhost/", nil)
	req.RemoteAddr = "127.0.0.1:1234"
	w := httptest.NewRecorder()
	a.Protect(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		denied(t, a, r.Context())
		w.WriteHeader(204)
	})).ServeHTTP(w, req)
	if w.Code != 204 {
		t.Fatal(w.Code)
	}
}

// Upgrade an isolated pre-007 schema, then use the normal migration runner,
// login and middleware. Never inherit public tables through search_path.
func TestPostgresSessionGeneration(t *testing.T) {
	dsn := os.Getenv("USECLOUD_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("requires disposable PostgreSQL")
	}
	ctx, cancel := context.WithTimeout(t.Context(), 45*time.Second)
	defer cancel()
	root, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal("test pool")
	}
	defer root.Close()
	schema := fmt.Sprintf("session_test_%d", time.Now().UnixNano())
	if _, err = root.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		t.Fatal("create schema")
	}
	defer func() {
		if _, err := root.Exec(t.Context(), "DROP SCHEMA "+schema+" CASCADE"); err != nil {
			t.Error("schema cleanup")
		}
	}()
	u, err := url.Parse(dsn)
	if err != nil {
		t.Fatal("test URL")
	}
	q := u.Query()
	q.Set("search_path", schema)
	u.RawQuery = q.Encode()
	pool, err := pgxpool.New(ctx, u.String())
	if err != nil {
		t.Fatal("schema pool")
	}
	defer pool.Close()
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, sql, args...); err != nil {
			t.Fatal("fixture SQL failed")
		}
	}
	exec("CREATE TABLE schema_migrations(name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())")
	entries, err := migrations.Files.ReadDir(".")
	if err != nil {
		t.Fatal(err)
	}
	for _, entry := range entries {
		if entry.Name() >= "007_" {
			break
		}
		sql, err := migrations.Files.ReadFile(entry.Name())
		if err != nil {
			t.Fatal(err)
		}
		exec(string(sql))
		exec("INSERT INTO schema_migrations(name) VALUES($1)", entry.Name())
	}
	if err := (Auth{Pool: pool}).Bootstrap(ctx, "synthetic-only"); err != nil {
		t.Fatal("bootstrap")
	}
	legacy := &http.Cookie{Name: "usecloud_session", Value: strings.Repeat("a", 64)}
	req := httptest.NewRequest("GET", "http://localhost/", nil)
	req.AddCookie(legacy)
	exec("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,'owner',now()+interval '1 hour'),('other','owner',now()+interval '1 hour')", tokenHash(req))
	open := func() Auth {
		db, err := database.Open(ctx, u.String())
		if err != nil {
			t.Fatal("migration failed")
		}
		t.Cleanup(db.Pool.Close)
		return Auth{Pool: db.Pool, Origin: "http://localhost"}
	}
	a := open()
	var distinct bool
	if err := pool.QueryRow(ctx, "SELECT count(distinct generation)=2 FROM sessions").Scan(&distinct); err != nil || !distinct {
		t.Fatal("backfill")
	}
	protect := func(cookie *http.Cookie, origin string, status int) context.Context {
		t.Helper()
		r := httptest.NewRequest("GET", "http://localhost/", nil).WithContext(ctx)
		if cookie != nil {
			r.AddCookie(cookie)
		}
		r.Header.Set("Origin", origin)
		r.Header.Set("X-Usecloud-Role", "admin")
		r.Header.Set("X-Usecloud-User", "owner")
		w := httptest.NewRecorder()
		var got context.Context
		a.Protect(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			got = r.Context()
			w.WriteHeader(204)
		})).ServeHTTP(w, r)
		if w.Code != status {
			t.Fatalf("Protect %d, want %d", w.Code, status)
		}
		return got
	}
	active := func(c context.Context) SessionGeneration {
		t.Helper()
		g, ok := a.CurrentAdminSession(c)
		if !ok || g.Bytes() == ([16]byte{}) {
			t.Fatal("missing admin generation")
		}
		return g
	}
	protect(nil, "", 401)
	protect(legacy, "https://other.invalid", 403)
	old := protect(legacy, "", 204)
	gen := active(old)
	// Query the protected row twice with different limiting clocks. Neither
	// check may touch last_seen_at or switch to the other live login.
	absolute := time.Now().UTC().Truncate(time.Second).Add(time.Hour)
	for _, idle := range []time.Time{absolute.Add(time.Hour), absolute.Add(-30 * time.Minute)} {
		exec("UPDATE sessions SET expires_at=$1,last_seen_at=$2 WHERE token_hash=$3", absolute, idle.Add(-12*time.Hour), tokenHash(req))
		want := absolute
		if idle.Before(want) {
			want = idle
		}
		got, until, ok := a.CurrentAdminSessionDeadline(old)
		if !ok || got != gen || !until.Equal(want) {
			t.Fatal("wrong protected session deadline")
		}
	}
	exec("UPDATE sessions SET last_seen_at=now() WHERE token_hash=$1", tokenHash(req))
	list := httptest.NewRecorder()
	a.Sessions(list, req.WithContext(old))
	var payload struct {
		Sessions []map[string]any `json:"sessions"`
	}
	if list.Code != 200 || json.Unmarshal(list.Body.Bytes(), &payload) != nil || len(payload.Sessions) != 2 {
		t.Fatal("session list unavailable")
	}
	found := false
	for _, row := range payload.Sessions {
		if len(row) != 5 || row["createdAt"] == nil || row["expiresAt"] == nil || row["lastSeenAt"] == nil {
			t.Fatal("session list contract")
		}
		if row["current"] == true && row["id"] == tokenHash(req) {
			found = true
		}
	}
	if !found {
		t.Fatal("current session identity changed")
	}
	exec("UPDATE sessions SET last_seen_at=now()-interval '1 hour'")
	if active(old) != gen {
		t.Fatal("live idle session rejected")
	}
	var unchanged bool
	if err := pool.QueryRow(ctx, "SELECT bool_and(last_seen_at<now()-interval '5 minutes') FROM sessions").Scan(&unchanged); err != nil || !unchanged {
		t.Fatal("review extended idle time")
	}
	a.Pool.Close()
	denied(t, a, old)
	a = open()
	old = protect(legacy, "", 204)
	if active(old) != gen {
		t.Fatal("generation changed on reopen")
	}
	denied(t, a, context.WithValue(ctx, principalKey{}, User(old)))
	p := User(old)
	p.ID = "another"
	denied(t, a, context.WithValue(old, principalKey{}, p))
	dev := a
	dev.Development = true
	req.RemoteAddr = "127.0.0.1:1234"
	dev.Protect(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) { denied(t, a, r.Context()) })).ServeHTTP(httptest.NewRecorder(), req.WithContext(old))
	login := func(previous *http.Cookie) *http.Cookie {
		r := httptest.NewRequest("POST", "http://localhost/", strings.NewReader(`{"username":"owner","password":"synthetic-only"}`)).WithContext(ctx)
		r.AddCookie(previous)
		w := httptest.NewRecorder()
		a.Login(w, r)
		if w.Code != 200 || len(w.Result().Cookies()) != 1 {
			t.Fatal("login failed")
		}
		var body map[string]any
		if json.Unmarshal(w.Body.Bytes(), &body) != nil || len(body) != 3 || body["id"] != "owner" || body["role"] != "admin" || body["username"] != "owner" {
			t.Fatal("login contract")
		}
		return w.Result().Cookies()[0]
	}
	first := login(legacy)
	denied(t, a, old)
	current := protect(first, "", 204)
	one := active(current)
	second := login(first)
	denied(t, a, current)
	protect(first, "", 401)
	current = protect(second, "", 204)
	two := active(current)
	if one == two || one == gen || two == gen {
		t.Fatal("login reused generation")
	}
	cancelled, stop := context.WithCancel(current)
	stop()
	denied(t, a, cancelled)
	for _, tc := range []struct{ name, change, undo string }{
		{"role", "UPDATE users SET role='user'", "UPDATE users SET role='admin'"},
		{"disabled", "UPDATE users SET disabled_at=now()", "UPDATE users SET disabled_at=NULL"},
		{"expired", "UPDATE sessions SET expires_at=now()", "UPDATE sessions SET expires_at=now()+interval '1 hour'"},
		{"idle", "UPDATE sessions SET last_seen_at=now()-interval '12 hours'", "UPDATE sessions SET last_seen_at=now()"},
	} {
		t.Log(tc.name)
		func() {
			exec(tc.change)
			defer exec(tc.undo)
			denied(t, a, current)
			if tc.name == "role" {
				denied(t, a, protect(second, "", 204))
			} else {
				protect(second, "", 401)
			}
		}()
	}
	if active(current) != two {
		t.Fatal("unstable read")
	}
	exec("UPDATE sessions SET revoked_at=now()")
	denied(t, a, current)
	protect(second, "", 401)
}
