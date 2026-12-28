//go:build linux

package apppackage_test

import (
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

	"github.com/jackc/pgx/v5/pgxpool"
	"usecloudos/backend/internal/appmanager"
	"usecloudos/backend/internal/apppackage"
	"usecloudos/backend/internal/auth"
	"usecloudos/backend/internal/database"
	"usecloudos/backend/internal/platform"
)

func TestArchiveReviewHTTP(t *testing.T) {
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
	schema := fmt.Sprintf("review_%d", time.Now().UnixNano())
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
	catalog := t.TempDir()
	handler := platform.HTTP{Manager: &appmanager.Manager{Repository: db}, Database: db, Auth: a, CatalogRoot: catalog}.Bind(http.NotFoundHandler())
	f := apppackage.ReviewedImmichFixture(t)
	sig := f.Signature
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
	const base = "/api/v1/store/releases"
	const app = "/immich/3.4.2"
	request := func(path, body, site string, want int) string {
		t.Helper()
		method := "GET"
		if body != "" {
			method = "POST"
		}
		req := httptest.NewRequest(method, origin+base+path, strings.NewReader(body))
		req.Header.Set("Origin", site)
		req.Header.Set("X-Usecloud-Role", "admin")
		req.Header.Set("Content-Type", "application/json")
		if cookie != nil {
			req.AddCookie(cookie)
		}
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, req)
		if w.Code != want {
			t.Fatalf("%s got %d want %d", path, w.Code, want)
		}
		if want == 200 && w.Header().Get("Cache-Control") != "no-store" {
			t.Fatal("cacheable")
		}
		out := w.Body.String()
		for _, private := range []string{catalog, f.Digest, sig.KeyID, sig.Digest, sig.PublicKey, sig.Value, "generation", "token_hash", "family_subject"} {
			if strings.Contains(out, private) {
				t.Fatal("private field")
			}
		}
		return out
	}
	now := time.Now().UTC().Truncate(time.Second)
	expiry := now.Add(time.Hour).Format(time.RFC3339)
	until := now.Add(2 * time.Hour).Format(time.RFC3339)
	approve := fmt.Sprintf(`{"archiveSha256":%q,"contentSha256":%q,"signerKeyId":%q,"expires":%q}`, f.Digest, sig.Digest, sig.KeyID, expiry)
	renew := fmt.Sprintf(`{"revision":"0","expires":%q,"until":%q}`, expiry, until)
	revoke := fmt.Sprintf(`{"revision":"1","expires":%q}`, until)
	read := func(path, pkg string) {
		t.Helper()
		var v map[string]string
		if json.Unmarshal([]byte(request(path, "", origin, 200)), &v) != nil || v["package"] != pkg || v["production"] != "blocked" || v["lanDefault"] != "default-off" {
			t.Fatal("projection", path)
		}
		for _, field := range []string{"registration", "start", "config", "data", "cache", "readOnlyMedia", "credentials", "isolation", "lan", "interface", "configBackup", "libraryBackup", "mediaBackup", "rollback"} {
			if v[field] != "unknown" {
				t.Fatal("unverified claim", field)
			}
		}
	}
	request("", "", origin, 401)
	login()
	request(app+"/approve", approve, "", 403)
	request(app+"/approve", approve, "https://other.invalid", 403)
	request(app+"/approve", approve[:len(approve)-1]+`,"role":"admin"}`, origin, 400)
	request(app+"/approve", approve[:len(approve)-1]+`,"expires":"x"}`, origin, 400)
	request(app+"/approve", strings.Repeat(" ", 4097), origin, 400)
	request(app+"/review/0?path=x", "", origin, 400)
	request("/bad%2Fid/3.4.2/review/0", "", origin, 400)
	exec("UPDATE users SET role='user'")
	request("", "", origin, 403)
	request(app+"/approve", approve, origin, 403)
	request(app+"/review/0", "", origin, 403)
	exec("UPDATE users SET role='admin'")
	request(app+"/approve", approve, origin, 204)
	request(app+"/approve", approve, origin, 409)
	if !strings.Contains(request("", "", origin, 200), `"status":"recorded"`) {
		t.Fatal("record missing")
	}
	const first = app + "/review/0"
	read(first, "unknown")
	dir := filepath.Join(catalog, "group-review")
	if err := os.Mkdir(dir, 0700); err != nil {
		t.Fatal(err)
	}
	file := filepath.Join(dir, "immich@3.4.2.zip")
	write := func(data []byte) {
		t.Helper()
		if err := os.WriteFile(file, data, 0600); err != nil {
			t.Fatal(err)
		}
	}
	write(f.Archive)
	read(first, "unknown")
	if err := db.TrustPublisher(ctx, database.Publisher{KeyID: sig.KeyID, PublisherID: sig.PublisherID, Name: sig.PublisherName, PublicKey: sig.PublicKey}); err != nil {
		t.Fatal("trust fixture")
	}
	read(first, "signature-matched-offline")
	// Even a matching ZIP, signer and content digest cannot bind another app.
	request("/other/3.4.2/approve", approve, origin, 204)
	if err := os.WriteFile(filepath.Join(dir, "other@3.4.2.zip"), f.Archive, 0600); err != nil {
		t.Fatal(err)
	}
	read("/other/3.4.2/review/0", "unknown")
	exec(`INSERT INTO trusted_release_pins(app_id,version,archive_sha256,content_sha256,signer_key_id,approved_by,approved_at,expires_at)
 SELECT 'expired','3.4.2',archive_sha256,content_sha256,signer_key_id,approved_by,now()-interval '2 days',now()-interval '1 day'
 FROM trusted_release_pins WHERE app_id='immich'`)
	if !strings.Contains(request("/expired/3.4.2", "", origin, 200), `"status":"expired"`) {
		t.Fatal("expired approval")
	}
	read("/expired/3.4.2/review/0", "unknown")
	request(app+"/revoke", strings.Replace(revoke, until, expiry, 1), origin, 409)
	if err := os.Rename(file, file+".saved"); err != nil {
		t.Fatal(err)
	}
	read(first, "unknown")
	if err := os.Symlink(file+".saved", file); err != nil {
		t.Fatal(err)
	}
	read(first, "unknown")
	if err := os.Remove(file); err != nil {
		t.Fatal(err)
	}
	write(make([]byte, 1<<20+1))
	read(first, "unknown")
	write(apppackage.ReviewedImmichFixture(t).Archive)
	read(first, "unknown")
	write(f.Archive)
	exec("UPDATE publisher_keys SET publisher_name='Different'")
	read(first, "unknown")
	exec("UPDATE publisher_keys SET publisher_name='Synthetic fixture'")
	read(first, "signature-matched-offline")
	var decisions int
	if err := db.Pool.QueryRow(ctx, "SELECT count(*) FROM release_pin_decisions").Scan(&decisions); err != nil || decisions != 0 {
		t.Fatal("review mutated history")
	}
	request(app+"/renew", renew, origin, 204)
	request(app+"/renew", renew, origin, 409)
	read(first, "unknown")
	read(app+"/review/1", "signature-matched-offline")
	exec("UPDATE sessions SET revoked_at=now()")
	request(app+"/review/1", "", origin, 401)
	login()
	exec("UPDATE publisher_keys SET revoked_at=now()")
	read(app+"/review/1", "unknown")
	request(app+"/revoke", revoke, origin, 204)
	request(app+"/revoke", revoke, origin, 409)
	read(app+"/review/1", "unknown")
	if !strings.Contains(request(app, "", origin, 200), `"status":"revoked"`) {
		t.Fatal("revocation missing")
	}
}
