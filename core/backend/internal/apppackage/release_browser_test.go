//go:build linux && storebrowser

package apppackage_test

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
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

// TestStoreArchiveBrowser sends Chromium's requests through the actual router.
// The browser never receives the session cookie, database URL or signing key.
// No HTTP listener, runtime, extraction or installation is needed.
func TestStoreArchiveBrowser(t *testing.T) {
	if os.Getenv("USECLOUD_STORE_BROWSER") != "1" {
		t.Fatal("opt-in built Store and disposable PostgreSQL required")
	}
	dsn := os.Getenv("USECLOUD_TEST_DATABASE_URL")
	if dsn == "" {
		t.Fatal("requires disposable PostgreSQL")
	}
	ctx := t.Context()
	root, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal("pool")
	}
	defer root.Close()
	schema := fmt.Sprintf("browser_%d", time.Now().UnixNano())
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
	const origin = "https://localhost"
	a := auth.Auth{Pool: db.Pool, Origin: origin, SecureCookie: true}
	if a.Bootstrap(ctx, "synthetic-test-only") != nil {
		t.Fatal("bootstrap")
	}
	catalog := t.TempDir()
	handler := platform.HTTP{Manager: &appmanager.Manager{Repository: db}, Database: db, Auth: a, CatalogRoot: catalog}.Bind(http.NotFoundHandler())
	loginOwner := func() *http.Cookie {
		login := httptest.NewRequest("POST", origin+"/api/v1/login", strings.NewReader(`{"username":"owner","password":"synthetic-test-only"}`))
		login.Header.Set("Origin", origin)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, login)
		if len(rec.Result().Cookies()) != 1 {
			t.Fatal("login", rec.Code)
		}
		return rec.Result().Cookies()[0]
	}
	cookie := loginOwner()
	f := apppackage.ReviewedImmichFixture(t)
	sig := f.Signature
	if err := db.TrustPublisher(ctx, database.Publisher{KeyID: sig.KeyID, PublisherID: sig.PublisherID, Name: sig.PublisherName, PublicKey: sig.PublicKey}); err != nil {
		t.Fatal("fixture trust")
	}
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
	if _, err := apppackage.Inspect(f.Archive); err == nil {
		t.Fatal("group admitted for installation")
	}

	run, cancel := context.WithTimeout(ctx, 60*time.Second)
	defer cancel()
	cmd := exec.CommandContext(run, "node", "tests/store-archive-contract.mjs")
	cmd.Dir = "../../../frontend"
	cmd.Stderr = os.Stderr
	for _, key := range []string{"PATH", "HOME", "PLAYWRIGHT_BROWSERS_PATH", "CHROMIUM_EXECUTABLE_PATH", "LD_LIBRARY_PATH"} {
		if val, ok := os.LookupEnv(key); ok {
			cmd.Env = append(cmd.Env, key+"="+val)
		}
	}
	input, err := cmd.StdinPipe()
	if err != nil {
		t.Fatal(err)
	}
	output, err := cmd.StdoutPipe()
	if err != nil {
		t.Fatal(err)
	}
	if err = cmd.Start(); err != nil {
		t.Fatal(err)
	}
	defer func() {
		input.Close()
		cancel()
		if cmd.ProcessState == nil {
			_ = cmd.Wait()
		}
	}()
	send := func(value any) {
		t.Helper()
		if json.NewEncoder(input).Encode(value) != nil {
			t.Fatal("browser input")
		}
	}
	// Independent release record prepared by the synthetic publisher before
	// the catalog can change. No expectation is read back from the Store.
	send(map[string]string{"archiveSha256": f.Digest, "contentSha256": sig.Digest, "signerKeyId": sig.KeyID, "expires": time.Now().UTC().Add(time.Hour).Format(time.RFC3339)})
	const base = "/api/v1/store/releases"
	const exact = base + "/immich/3.4.2"
	serve := func(method, path, body, site, media, accept string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, origin+path, strings.NewReader(body)).WithContext(run)
		req.AddCookie(cookie)
		req.Header.Set("Origin", site)
		req.Header.Set("Content-Type", media)
		if accept != "" {
			req.Header.Set("Accept", accept)
		}
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, req)
		return w
	}
	const expired = base + "/expired/3.4.2"
	// Seed only historic state, which cannot be created by approving a past deadline.
	if _, err := db.Pool.Exec(ctx, `INSERT INTO trusted_release_pins(app_id,version,archive_sha256,content_sha256,signer_key_id,approved_by,approved_at,expires_at)
 SELECT 'expired','3.4.2',$1,$2,$3,family_subject,now()-interval '2 days',now()-interval '1 day' FROM users WHERE id='owner'`, f.Digest, sig.Digest, sig.KeyID); err != nil {
		t.Fatal("historical fixture")
	}
	scan := bufio.NewScanner(output)
	const candidate = "/api/v1/store/candidates/jellyfin"
	const paperPath = "/api/v1/store/candidates/paperless"
	anonymous := httptest.NewRecorder()
	handler.ServeHTTP(anonymous, httptest.NewRequest("GET", origin+paperPath, nil).WithContext(run))
	if anonymous.Code != 401 {
		t.Fatal("anonymous Paperless evidence")
	}
	paperReads := 0
	const syncPath = "/api/v1/store/candidates/syncthing"
	checks, reads, syncReads := 0, 0, 0
	for scan.Scan() {
		var in struct{ Method, Path, Body, Origin, Media, Accept string }
		if json.Unmarshal(scan.Bytes(), &in) != nil {
			t.Fatal("invalid browser message")
		}
		switch in.Method + " " + in.Path {
		case "GET " + paperPath, "GET " + syncPath, "GET " + candidate, "GET /api/v1/session", "GET /api/v1/apps", "GET /api/v1/catalog", "GET /api/v1/permissions", "GET /api/v1/notifications",
			"GET " + base, "GET " + expired, "GET " + exact, "GET " + exact + "/review/0", "POST " + exact + "/approve", "POST " + exact + "/revoke":
		default:
			t.Fatal("unexpected browser request")
		}
		w := serve(in.Method, in.Path, in.Body, in.Origin, in.Media, in.Accept)
		var legacySync string
		if in.Path == candidate || in.Path == syncPath || in.Path == paperPath {
			var attempt int
			if in.Body != "" || checks != 0 {
				t.Fatal("unexpected candidate request")
			}
			if in.Path == paperPath {
				if in.Accept != "application/json" {
					t.Fatal("unexpected Paperless profile")
				}
				paperReads++
				attempt = paperReads
			} else if in.Path == syncPath {
				if in.Accept != syncProfile {
					t.Fatal("unexpected Syncthing profile")
				}
				// Independent same-session legacy probe. Its body is assertion
				// input only and never becomes a browser response.
				legacy := serve("GET", syncPath, "", in.Origin, "", "application/json")
				if legacy.Code != w.Code || (legacy.Code == 200 && legacy.Header().Get("Cache-Control") != "no-store") {
					t.Fatal("Syncthing legacy authorization or cache policy differs")
				}
				legacySync = legacy.Body.String()
				syncReads++
				attempt = syncReads
			} else {
				reads++
				attempt = reads
				if in.Accept != buildProfile {
					t.Fatal("unexpected build profile")
				}
				// Probe legacy authorization independently. Only w is delivered to Chromium.
				probe := serve("GET", candidate, "", in.Origin, "", "application/json")
				if probe.Code != w.Code {
					t.Fatal("profile authorization differs")
				}
				if w.Code == 200 {
					checkBuildProfile(t, probe, w)
				}
			}
			switch attempt {
			case 1, 2:
				if w.Code != 200 || w.Header().Get("Cache-Control") != "no-store" {
					t.Fatal("candidate not confirmed")
				}
				if attempt == 2 {
					// The bridge drops this response. Revoke before the explicit retry.
					if _, err := db.Pool.Exec(ctx, "UPDATE sessions SET revoked_at=now() WHERE revoked_at IS NULL"); err != nil {
						t.Fatal("revoke session")
					}
				}
			case 3:
				if w.Code != 401 {
					t.Fatal("revoked session accepted")
				}
				// A fresh production-style login supplies the next journey.
				cookie = loginOwner()
			default:
				t.Fatal("implicit replay")
			}
		}
		if in.Path == exact+"/review/0" {
			checks++
			if checks == 1 {
				write(apppackage.ReviewedImmichFixture(t).Archive)
			} else {
				// Ensure the later withdrawal fails even with the original ZIP restored.
				write(f.Archive)
			}
		}
		if in.Path == expired {
			for _, path := range []string{exact, expired} {
				stale := serve("GET", path+"/review/0", "", "", "", "")
				var result map[string]string
				if stale.Code != 200 || json.Unmarshal(stale.Body.Bytes(), &result) != nil || result["package"] != "unknown" || result["production"] != "blocked" {
					t.Fatal("stale selection confirmed")
				}
			}
			if _, err := db.Pool.Exec(ctx, "UPDATE users SET role='user' WHERE id='owner'"); err != nil {
				t.Fatal("fixture role")
			}
		}
		send(map[string]any{"status": w.Code, "body": w.Body.String(), "type": w.Header().Get("Content-Type"), "legacySync": legacySync})
	}
	if scan.Err() != nil || cmd.Wait() != nil || checks != 2 || reads != 3 || syncReads != 3 || paperReads != 3 {
		t.Fatal("browser contract failed")
	}
	if serve("GET", base, "", "", "", "").Code != 403 {
		t.Fatal("ordinary user received decisions")
	}
	for _, accept := range []string{"", "application/json", syncProfile} {
		if serve("GET", syncPath, "", "", "", accept).Code != 403 {
			t.Fatal("ordinary user received Syncthing evidence")
		}
	}
	if serve("GET", candidate, "", "", "", "").Code != 403 || serve("GET", candidate, "", "", "", buildProfile).Code != 403 {
		t.Fatal("ordinary user received candidate")
	}
	if serve("GET", paperPath, "", "", "", "application/json").Code != 403 {
		t.Fatal("ordinary user received Paperless evidence")
	}
	if _, err := db.Pool.Exec(ctx, "UPDATE sessions SET expires_at=now() WHERE revoked_at IS NULL"); err != nil {
		t.Fatal("expire session")
	}
	if serve("GET", paperPath, "", "", "", "application/json").Code != 401 {
		t.Fatal("expired Paperless session accepted")
	}
	var clean bool
	if err := db.Pool.QueryRow(ctx, `SELECT NOT EXISTS(SELECT FROM installed_apps) AND NOT EXISTS(SELECT FROM jobs) AND NOT EXISTS(SELECT FROM trusted_release_pins WHERE app_id IN ('jellyfin','syncthing','paperless')) AND NOT EXISTS(SELECT FROM app_permissions)`).Scan(&clean); err != nil || !clean {
		t.Fatal("unexpected admission")
	}
}

const syncProfile = `application/json; profile="syncthing-review-v2"`
const buildProfile = `application/json; profile="jellyfin-build-v1"`

func checkBuildProfile(t *testing.T, legacy, extended *httptest.ResponseRecorder) {
	t.Helper()
	decode := func(r *httptest.ResponseRecorder) map[string]json.RawMessage {
		t.Helper()
		var body map[string]json.RawMessage
		if r.Header().Get("Vary") != "Accept" || r.Header().Get("Cache-Control") != "no-store" || json.Unmarshal(r.Body.Bytes(), &body) != nil {
			t.Fatal("invalid candidate representation")
		}
		return body
	}
	old, next := decode(legacy), decode(extended)
	project := next["projectBuild"]
	delete(next, "projectBuild")
	if _, ok := old["projectBuild"]; ok || !reflect.DeepEqual(old, next) {
		t.Fatal("project profile changed official snapshot")
	}
	// Independent expectations from the reviewed source pins and #235 gaps.
	const expected = `{
 "candidate":"jellyfin-project-12.4-amd64-v1","platform":"linux/amd64",
 "server":"83d0d0e7f76e23e2e085c8ff67d28b772d35967d",
 "web":"0a580ce8df89282dfd120b6d5efb8e106da23bd5",
 "packaging":"12a5fb713de032ee311b5ec9c2639293aa329665",
 "dockerfile":"sha256:b56d241c6380884b66132e05e7b0931060312c42088614caee01bc1cc8ed0c25",
 "status":"HOLD","publisher":null,"outputDigest":null,"package":null,
 "provenance":"unproven","installation":"blocked",
 "blockers":["WebBase","ServerBase","RuntimeBase","Node","NPM","Dotnet","FFmpeg",
 "Recipe","Toolchain","NPMLock","NPMClosure","NuGetClosure","APTSnapshot",
 "APTClosure","AdditionalDownloads","independentLock"]
 }`
	var got, want map[string]any
	if json.Unmarshal(project, &got) != nil || json.Unmarshal([]byte(expected), &want) != nil || !reflect.DeepEqual(got, want) {
		t.Fatal("unexpected project build evidence")
	}
}
