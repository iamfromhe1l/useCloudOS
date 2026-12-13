package database

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"go.yaml.in/yaml/v3"
	"usecloudos/backend/internal/apppackage"
	"usecloudos/backend/internal/auth"
	"usecloudos/backend/internal/registry"
	"usecloudos/backend/internal/registrytest"
	"usecloudos/backend/migrations"
)

// Each run owns a temporary schema, never the live platform tables.
func isolatedPostgres(t *testing.T) (context.Context, string) {
	t.Helper()
	connection := os.Getenv("USECLOUD_TEST_DATABASE_URL")
	if connection == "" {
		t.Skip("set USECLOUD_TEST_DATABASE_URL to run isolated PostgreSQL integration")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	t.Cleanup(cancel)
	pool, err := pgxpool.New(ctx, connection)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	schema := fmt.Sprintf("usecloud_test_%d", time.Now().UnixNano())
	identifier := pgx.Identifier{schema}.Sanitize()
	if _, err = pool.Exec(ctx, "CREATE SCHEMA "+identifier); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		cleanup, stop := context.WithTimeout(context.Background(), 5*time.Second)
		defer stop()
		// Drop the schema via a fresh connection even after a process restart.
		pool.Reset()
		if _, err := pool.Exec(cleanup, "DROP SCHEMA "+identifier+" CASCADE"); err != nil {
			t.Error(err)
		}
	})
	parsed, err := url.Parse(connection)
	if err != nil {
		t.Fatal(err)
	}
	query := parsed.Query()
	query.Set("search_path", schema)
	parsed.RawQuery = query.Encode()
	return ctx, parsed.String()
}

func TestPostgresRegistryAndSessions(t *testing.T) {
	ctx, connection := isolatedPostgres(t)
	database, err := Open(ctx, connection)
	if err != nil {
		t.Fatal(err)
	}
	defer database.Pool.Close()
	record := registry.Application{Manifest: registrytest.Manifest(), Status: "running", Trust: "unsigned", InstallPath: "/private/package", DataPath: "/private/data", Grants: []string{"system.read"}, InstalledAt: time.Now(), UpdatedAt: time.Now()}
	if err = database.Save(ctx, record); err != nil {
		t.Fatal(err)
	}
	loaded, err := database.Get(ctx, "example")
	if err != nil || !loaded.Has("system.read") || loaded.Has("docker.manage") || loaded.InstallPath != record.InstallPath {
		t.Fatalf("registry roundtrip: %v", err)
	}
	raw, _ := json.Marshal(loaded)
	if strings.Contains(string(raw), "/private/") {
		t.Fatal("private paths exposed")
	}
	list, err := database.List(ctx)
	if err != nil || len(list) != 1 {
		t.Fatal("registry list")
	}
	if err = database.Delete(ctx, "example"); err != nil {
		t.Fatal(err)
	}
	var grants int
	if err = database.Pool.QueryRow(ctx, "SELECT count(*) FROM app_permissions").Scan(&grants); err != nil || grants != 0 {
		t.Fatal("grants did not cascade")
	}
	authentication := auth.Auth{Pool: database.Pool}
	if err = authentication.Bootstrap(ctx, "test-only-long-password"); err != nil {
		t.Fatal(err)
	}
	// Explicit household lifecycle inside this test's disposable schema only.
	household := auth.PostgresHousehold{Pool: database.Pool}
	if _, err := database.Pool.Exec(ctx, `INSERT INTO users(id,username,password_hash,role) VALUES('family-fixture','family-fixture','unused-fixture-hash','user')`); err != nil {
		t.Fatal(err)
	}
	memberIdentity := func() auth.FamilyMember {
		t.Helper()
		members, err := household.EligibleMembers(ctx)
		if err != nil {
			t.Fatal(err)
		}
		for _, member := range members {
			if member.ID == "family-fixture" {
				return member
			}
		}
		return auth.FamilyMember{}
	}
	memberGeneration := func() string { return memberIdentity().Generation }
	if memberGeneration() != "" {
		t.Fatal("existing account automatically enrolled")
	}
	if err := household.Enroll(ctx, "family-fixture"); err != nil {
		t.Fatal(err)
	}
	firstGeneration := memberGeneration()
	firstSubject := memberIdentity().Subject
	if firstSubject == "" {
		t.Fatal("missing account subject")
	}
	if firstGeneration == "" {
		t.Fatal("missing enrollment generation")
	}
	if err := household.Enroll(ctx, "family-fixture"); err != nil || memberGeneration() != firstGeneration {
		t.Fatal("repeat enrollment not idempotent")
	}
	if err := household.Exclude(ctx, "family-fixture"); err != nil || memberGeneration() != "" {
		t.Fatal("exclusion did not retire membership")
	}
	if err := household.Enroll(ctx, "family-fixture"); err != nil {
		t.Fatal(err)
	}
	secondGeneration := memberGeneration()
	if memberIdentity().Subject != firstSubject {
		t.Fatal("re-enrollment changed account subject")
	}
	if secondGeneration == firstGeneration || secondGeneration == "" {
		t.Fatal("re-enrollment reused generation")
	}
	if _, err := database.Pool.Exec(ctx, `UPDATE users SET disabled_at=now() WHERE id='family-fixture'`); err != nil {
		t.Fatal(err)
	}
	if memberGeneration() != "" {
		t.Fatal("disabled account retained membership")
	}
	if _, err := database.Pool.Exec(ctx, `UPDATE users SET disabled_at=NULL WHERE id='family-fixture'`); err != nil {
		t.Fatal(err)
	}
	if memberGeneration() != "" {
		t.Fatal("re-enabled account was implicitly enrolled")
	}
	if err := household.Enroll(ctx, "family-fixture"); err != nil {
		t.Fatal(err)
	}
	if memberGeneration() == secondGeneration {
		t.Fatal("previous generation reactivated")
	}
	if _, err := database.Pool.Exec(ctx, `DELETE FROM users WHERE id='family-fixture'`); err != nil {
		t.Fatal(err)
	}
	if memberGeneration() != "" {
		t.Fatal("deleted account retained membership")
	}
	if _, err := database.Pool.Exec(ctx, `INSERT INTO users(id,username,password_hash,role) VALUES('family-fixture','family-fixture','unused-fixture-hash','user')`); err != nil {
		t.Fatal(err)
	}
	if err := household.Enroll(ctx, "family-fixture"); err != nil {
		t.Fatal(err)
	}
	if memberIdentity().Subject == "" || memberIdentity().Subject == firstSubject {
		t.Fatal("new account reused old subject")
	}

	login := httptest.NewRecorder()
	authentication.Login(login, httptest.NewRequest("POST", "http://localhost/api/v1/login", strings.NewReader(`{"username":"owner","password":"test-only-long-password"}`)))
	if login.Code != 200 {
		t.Fatalf("login: %d %s", login.Code, login.Body.String())
	}
	cookies := login.Result().Cookies()
	if len(cookies) != 1 || !cookies[0].HttpOnly {
		t.Fatal("session cookie")
	}
	handler := authentication.Protect(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if auth.User(r.Context()).Role != "admin" {
			t.Error("principal")
		}
		w.WriteHeader(204)
	}))
	request := httptest.NewRequest("GET", "http://localhost/api/v1/session", nil)
	request.AddCookie(cookies[0])
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != 204 {
		t.Fatal("session authentication")
	}
	authentication.Logout(httptest.NewRecorder(), request)
	response = httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != 401 {
		t.Fatal("revoked session accepted")
	}
	// Existing database migration is idempotent and preserves platform state.
	if err := database.migrate(ctx); err != nil {
		t.Fatal(err)
	}
	wrong := httptest.NewRecorder()
	authentication.Login(wrong, httptest.NewRequest("POST", "http://localhost/api/v1/login", strings.NewReader(`{"username":"owner","password":"wrong"}`)))
	if wrong.Code != 401 {
		t.Fatal("wrong password accepted")
	}
	loginAgain := httptest.NewRecorder()
	authentication.Login(loginAgain, httptest.NewRequest("POST", "http://localhost/api/v1/login", strings.NewReader(`{"username":"owner","password":"test-only-long-password"}`)))
	if loginAgain.Code != 200 {
		t.Fatal("second login")
	}
	second := httptest.NewRequest("DELETE", "http://localhost/api/v1/sessions", nil)
	second.AddCookie(loginAgain.Result().Cookies()[0])
	authentication.Protect(http.HandlerFunc(authentication.RevokeSessions)).ServeHTTP(httptest.NewRecorder(), second)
	denied := httptest.NewRecorder()
	handler.ServeHTTP(denied, second)
	if denied.Code != 401 {
		t.Fatal("revoke all failed")
	}
	loginAgain = httptest.NewRecorder()
	authentication.Login(loginAgain, httptest.NewRequest("POST", "http://localhost/api/v1/login", strings.NewReader(`{"username":"owner","password":"test-only-long-password"}`)))
	_, _ = database.Pool.Exec(ctx, "UPDATE sessions SET expires_at=now()-interval '1 second' WHERE user_id='owner'")
	expired := httptest.NewRequest("GET", "http://localhost/api/v1/session", nil)
	expired.AddCookie(loginAgain.Result().Cookies()[0])
	denied = httptest.NewRecorder()
	handler.ServeHTTP(denied, expired)
	if denied.Code != 401 {
		t.Fatal("expired session accepted")
	}
	var auditCount int
	if err := database.Pool.QueryRow(ctx, "SELECT count(*) FROM audit_events").Scan(&auditCount); err != nil || auditCount < 5 {
		t.Fatal("audit missing")
	}

	// Cryptographic validity and publisher trust are independent.
	stage := t.TempDir()
	manifest := registrytest.Manifest()
	manifest.Backend = nil
	rawManifest, _ := yaml.Marshal(manifest)
	_ = os.WriteFile(filepath.Join(stage, "manifest.yaml"), rawManifest, 0600)
	archive, err := apppackage.Pack(stage)
	if err != nil {
		t.Fatal(err)
	}
	public, key, _ := ed25519.GenerateKey(rand.Reader)
	archive, err = apppackage.Sign(archive, key, "test-publisher", "Test publisher")
	if err != nil {
		t.Fatal(err)
	}
	pack, err := apppackage.Inspect(archive)
	if err != nil {
		t.Fatal(err)
	}
	if err := database.ResolveTrust(ctx, pack); err != nil || pack.Trust != "signed" {
		t.Fatal("unknown publisher trusted")
	}
	if err := database.TrustPublisher(ctx, Publisher{KeyID: apppackage.Fingerprint(public), PublisherID: "test-publisher", Name: "Test publisher", PublicKey: base64.StdEncoding.EncodeToString(public)}); err != nil {
		t.Fatal(err)
	}
	if err := database.ResolveTrust(ctx, pack); err != nil || pack.Trust != "verified" {
		t.Fatal("trusted publisher not verified")
	}
	_, _ = database.Pool.Exec(ctx, "UPDATE publisher_keys SET revoked_at=now() WHERE key_id=$1", pack.Signature.KeyID)
	if database.ResolveTrust(ctx, pack) == nil || database.KeyAllowed(ctx, pack.Signature.KeyID) {
		t.Fatal("revoked publisher accepted")
	}
	t.Run("update history", func(t *testing.T) {
		at := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
		insert := func(when time.Time, action, target, result string) {
			t.Helper()
			_, err := database.Pool.Exec(ctx, `INSERT INTO audit_events(created_at,actor,action,target,result) VALUES($1,'synthetic',$2,$3,$4)`, when, action, target, result)
			if err != nil {
				t.Fatal(err)
			}
		}
		for i := range 21 {
			insert(at.Add(time.Duration(i)*time.Second), "app.update", "example", "success")
		}
		recent := at.Add(time.Minute)
		insert(recent, "app.update", "example", "rolled_back")
		insert(recent, "app.update", "example", "recovery_required")
		insert(recent, "app.update", "example", "private synthetic detail")
		insert(recent, "app.install", "example", "rejected")
		insert(recent, "app.update", "other", "rejected")
		got, err := database.UpdateHistory(ctx, "example")
		if err != nil || len(got) != 20 {
			t.Fatalf("history length %d: %v", len(got), err)
		}
		if got[0].Result != "recovery_required" || got[1].Result != "rolled_back" || !got[0].OccurredAt.Equal(recent) {
			t.Fatal("wrong event order or unexpected event")
		}
		for i, event := range got[2:] {
			if event.Result != "success" || !event.OccurredAt.Equal(at.Add(time.Duration(20-i)*time.Second)) {
				t.Fatalf("unexpected history entry at %d", i+2)
			}
		}
		empty, err := database.UpdateHistory(ctx, "absent")
		if err != nil || empty == nil || len(empty) != 0 {
			t.Fatalf("expected allocated empty history: %v", err)
		}
	})

}

// Seed the last pre-household schema, then let Core apply 004/005 on Open.
func TestPostgresFamilyMigrationAndReopen(t *testing.T) {
	familyMigrationAndReopen(t, func() {})
}

func familyMigrationAndReopen(t *testing.T, betweenOpens func()) {
	t.Helper()
	ctx, connection := isolatedPostgres(t)
	legacy, err := pgx.Connect(ctx, connection)
	if err != nil {
		t.Fatal(err)
	}
	defer legacy.Close(ctx)
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := legacy.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec("CREATE TABLE schema_migrations(name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())")
	for _, name := range []string{"001_platform.sql", "002_security.sql", "003_signature_history.sql"} {
		sql, err := migrations.Files.ReadFile(name)
		if err != nil {
			t.Fatal(err)
		}
		exec(string(sql))
		exec("INSERT INTO schema_migrations(name) VALUES($1)", name)
	}
	exec(`INSERT INTO users(id,username,password_hash,role) VALUES
 ('owner','Owner','unused','admin'), ('guest','Guest','unused','user');
 INSERT INTO notifications(user_id,app_id,message) VALUES
 ('owner','files','owner fixture'), ('guest','files','guest fixture')`)

	const state = `SELECT
 (SELECT jsonb_agg(to_jsonb(u)-'family_subject' ORDER BY id) FROM users u)::text,
 (SELECT jsonb_agg(to_jsonb(n) ORDER BY id) FROM notifications n)::text`
	var accounts, notices string
	if err := legacy.QueryRow(ctx, state).Scan(&accounts, &notices); err != nil {
		t.Fatal(err)
	}
	if err := legacy.Close(ctx); err != nil {
		t.Fatal(err)
	}

	var owner, guest, generation string
	for pass := 0; pass < 2; pass++ {
		db, err := Open(ctx, connection)
		if err != nil {
			t.Fatal(err)
		}
		defer db.Pool.Close()
		var users, notifications, a, b string
		if err := db.Pool.QueryRow(ctx, state).Scan(&users, &notifications); err != nil {
			t.Fatal(err)
		}
		if users != accounts || notifications != notices {
			t.Fatalf("legacy data or ownership changed on open %d", pass+1)
		}
		if err := db.Pool.QueryRow(ctx, `SELECT a.family_subject::text,b.family_subject::text
 FROM users a, users b WHERE a.id='owner' AND b.id='guest'`).Scan(&a, &b); err != nil {
			t.Fatal(err)
		}
		household := auth.PostgresHousehold{Pool: db.Pool}
		if pass == 0 {
			owner, guest = a, b
			if owner == guest {
				t.Fatal("legacy accounts share a subject")
			}
			var count int
			if err := db.Pool.QueryRow(ctx, "SELECT count(*) FROM household_memberships").Scan(&count); err != nil {
				t.Fatal(err)
			}
			if count != 0 {
				t.Fatal("migration implicitly enrolled legacy users")
			}
			if err := household.Enroll(ctx, "guest"); err != nil {
				t.Fatal(err)
			}
		} else if a != owner || b != guest {
			t.Fatal("account subjects changed on reopen")
		}
		members, err := household.EligibleMembers(ctx)
		if err != nil {
			t.Fatal(err)
		}
		if len(members) != 1 || members[0].ID != "guest" || members[0].Subject != guest || members[0].Generation == "" {
			t.Fatal("expected only the explicitly enrolled guest")
		}
		if pass == 1 && members[0].Generation != generation {
			t.Fatal("enrollment changed on reopen")
		}
		generation = members[0].Generation
		db.Pool.Close()
		if pass == 0 {
			betweenOpens()
		}
	}
}
