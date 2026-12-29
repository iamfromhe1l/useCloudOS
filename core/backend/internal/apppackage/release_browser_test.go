//go:build linux && storebrowser

package apppackage_test

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"maps"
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

const origin = "https://localhost"

func storeRouter(t *testing.T) (*database.Database, string, platform.HTTP, func(string) *http.Cookie) {
	t.Helper()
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
	t.Cleanup(root.Close)
	schema := fmt.Sprintf("browser_%d", time.Now().UnixNano())
	if _, err = root.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		t.Fatal("schema")
	}
	t.Cleanup(func() {
		cleanup, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if _, err := root.Exec(cleanup, "DROP SCHEMA "+schema+" CASCADE"); err != nil {
			t.Error("cleanup")
		}
	})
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
	t.Cleanup(db.Pool.Close)

	a := auth.Auth{Pool: db.Pool, Origin: origin, SecureCookie: true}
	if a.Bootstrap(ctx, "synthetic-test-only") != nil {
		t.Fatal("bootstrap")
	}
	catalog := t.TempDir()
	router := platform.HTTP{Manager: &appmanager.Manager{Repository: db}, Database: db, Auth: a, CatalogRoot: catalog}
	handler := router.Bind(http.NotFoundHandler())
	loginUser := func(username string) *http.Cookie {
		login := httptest.NewRequest("POST", origin+"/api/v1/login", strings.NewReader(fmt.Sprintf(`{"username":%q,"password":"synthetic-test-only"}`, username)))
		login.Header.Set("Origin", origin)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, login)
		if rec.Code != 200 || len(rec.Result().Cookies()) != 1 {
			t.Fatal("login", rec.Code)
		}
		return rec.Result().Cookies()[0]
	}
	return db, catalog, router, loginUser
}

func TestStoreSupplyEvidence(t *testing.T) {
	db, _, router, login := storeRouter(t)
	handler := router.Bind(http.NotFoundHandler())
	const paper = "53e5bf00b0c128b4b97abf112851c0448d22293c"
	const base = "/api/v1/store/candidates/"
	const marker = "synthetic-private-descriptor"
	subjects := map[string]map[string]any{}
	var cookie *http.Cookie
	get := func(path string, status int) map[string]any {
		t.Helper()
		req := httptest.NewRequest("GET", origin+base+path, nil)
		req.Header.Set("X-Usecloud-Role", "admin")
		req.Header.Set("X-Image-Digest", marker)
		if cookie != nil {
			req.AddCookie(cookie)
		}
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, req)
		if strings.Contains(w.Body.String(), "REDACT-ME") || w.Code != status || strings.Contains(w.Body.String(), marker) || strings.Contains(fmt.Sprint(w.Header()), marker) {
			t.Fatal("unexpected evidence response", w.Code)
		}
		if status != 200 {
			for _, key := range []string{"manifestDigest", "report", "sbomLink", "revision", "sha256:"} {
				if strings.Contains(w.Body.String(), key) {
					t.Fatal("denial exposed evidence")
				}
			}
			return nil
		}
		var v map[string]any
		if w.Header().Get("Cache-Control") != "no-store" || json.Unmarshal(w.Body.Bytes(), &v) != nil {
			t.Fatal("invalid evidence response")
		}
		return v
	}
	const path = "paperless/evidence/db"
	get(path, 401)
	cookie = login("owner")
	// Independent leaf pins, including distinct siblings under one release.
	for _, id := range []struct{ app, service, version, revision, digest string }{
		{"jellyfin", "main", "v12.4", "83d0d0e7f76e23e2e085c8ff67d28b772d35967d", "7da5184caa38c553f219f6772476540081f392a68049e2b68c923f6daf877f8e"},
		{"syncthing", "main", "v2.2.0", "4c7658921531133bfcb7f73679bf4263555d5332", "a250857548bf876094264846dc34fb3edfdb41421d84325596d16a138a21e4f5"},
		{"paperless", "webserver", "v3.6.3", paper, "b89a80ab0557f69a9cb8c99d2cc410654761cc7c39015fad16f1a2546fe0e801"},
		{"paperless", "db", "v3.6.3", paper, "07315615d76e42127d2030b527f049d8a0af49e64f2b6fe6fcde26f9ce4bf786"},
		{"paperless", "broker", "v3.6.3", paper, "15a8c5f03d7c1398ea55cc3863900137d7ce9e96ddd97cf519fd8256fdb73135"},
	} {
		got := get(id.app+"/evidence/"+id.service, 200)
		want := map[string]any{"app": id.app, "service": id.service, "version": id.version, "revision": id.revision, "manifestDigest": "sha256:" + id.digest, "platform": "linux/amd64", "origin": "unproven", "status": "unknown", "sbomLink": "unknown"}
		subjects[id.app+"/evidence/"+id.service] = want
		if !reflect.DeepEqual(got, want) {
			t.Fatal("wrong subject or invented observation", id.app, id.service)
		}
	}
	get("paperless/evidence/main", 404)
	get(path+"?platform=linux/arm64", 400)
	// Only the webserver has a linked source. Neither sidecar may inherit
	// even a fresh zero count. Keep the same authenticated session throughout.
	const primary = "paperless/evidence/webserver"
	for _, mode := range []string{"zero", "unknown", "unlinked", "stale", "available"} {
		handler = router.WithSupplyBrowserFixture("paperless", "webserver", mode).Bind(http.NotFoundHandler())
		for _, sibling := range []string{path, "paperless/evidence/broker"} {
			if !reflect.DeepEqual(get(sibling, 200), subjects[sibling]) {
				t.Fatal("evidence crossed services", mode)
			}
		}
		got := get(primary, 200)
		want := maps.Clone(subjects[primary])
		if mode != "unlinked" {
			want["sbomLink"] = "matched"
		}
		if mode != "unknown" && mode != "unlinked" {
			want["status"] = "available"
			if mode == "stale" {
				want["status"] = "stale"
			}
			report, ok := got["report"].(map[string]any)
			if !ok {
				t.Fatal("missing aggregate", mode)
			}
			observed := supplyTime(t, report["observedAt"])
			built := supplyTime(t, report["databaseBuiltAt"])
			age := time.Hour - time.Minute
			if mode == "stale" {
				age += 120 * time.Hour
			}
			if observed.Sub(built) != age || observed.After(time.Now()) {
				t.Fatal("unexpected observation dates", mode)
			}
			n := float64(1)
			if mode == "zero" {
				n = 0
			}
			want["report"] = map[string]any{
				"observedAt": report["observedAt"], "databaseBuiltAt": report["databaseBuiltAt"],
				"incomplete": true, "packageCount": float64(31), "matchCount": 2 * n,
				"severity": map[string]any{"critical": float64(0), "high": n, "medium": float64(0), "low": float64(0), "negligible": float64(0), "unknown": n},
				"fix":      map[string]any{"fixed": n, "notFixed": float64(0), "wontFix": float64(0), "unknown": n},
			}
		}
		if !reflect.DeepEqual(got, want) {
			t.Fatal("incorrect evidence disclosure", mode)
		}
	}
	ctx := t.Context()
	change := func(sql string) {
		t.Helper()
		tag, err := db.Pool.Exec(ctx, sql)
		if err != nil || tag.RowsAffected() != 1 {
			t.Fatal("fixture transition")
		}
	}
	change("UPDATE sessions SET revoked_at=now() WHERE revoked_at IS NULL")
	get(primary, 401)
	cookie = login("owner")
	change("UPDATE sessions SET expires_at=now() WHERE revoked_at IS NULL")
	get(primary, 401)
	cookie = login("owner")
	change("UPDATE users SET role='user' WHERE id='owner'")
	get(primary, 403)
	var clean bool
	if err := db.Pool.QueryRow(ctx, `SELECT NOT EXISTS(SELECT FROM installed_apps) AND NOT EXISTS(SELECT FROM jobs) AND NOT EXISTS(SELECT FROM trusted_release_pins) AND NOT EXISTS(SELECT FROM publisher_keys) AND NOT EXISTS(SELECT FROM app_permissions)`).Scan(&clean); err != nil || !clean {
		t.Fatal("unexpected trust or admission mutation")
	}
}

func supplyTime(t *testing.T, v any) time.Time {
	t.Helper()
	raw, _ := v.(string)
	stamp, err := time.Parse(time.RFC3339Nano, raw)
	if err != nil || !strings.HasSuffix(raw, "Z") {
		t.Fatal("invalid UTC date")
	}
	return stamp
}

// TestStoreArchiveBrowser sends Chromium's requests through the actual router.
// The browser never receives the session cookie, database URL or signing key.
// No HTTP listener, runtime, extraction or installation is needed.
func TestStoreArchiveBrowser(t *testing.T) {
	ctx := t.Context()
	db, catalog, router, loginUser := storeRouter(t)
	handler := router.Bind(http.NotFoundHandler())
	cookie := loginUser("owner")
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
	cmd.Env = []string{"TMPDIR=" + t.TempDir()}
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
	// A separate, real login takes over before the last report refresh.
	if _, err := db.Pool.Exec(ctx, `INSERT INTO users(id,username,password_hash,role) SELECT 'reader','reader',password_hash,'user' FROM users WHERE id='owner'`); err != nil {
		t.Fatal("reader fixture")
	}
	const supplyPrefix = paperPath + "/evidence/"
	steps := []struct {
		service, scenario string
		code              int
	}{
		{"webserver", "zero", 200}, {"db", "zero", 200}, {"broker", "zero", 200},
		{"webserver", "unknown", 200}, {"webserver", "stale", 200}, {"webserver", "available", 200}, {"webserver", "available", 403},
	}
	const memos = "/api/v1/store/candidates/memos"
	memosReads := 0
	memosCodes := []int{200, 200, 503, 200, 403, 401}
	supplyReads := 0
	paperReads := 0
	const syncPath = "/api/v1/store/candidates/syncthing"
	checks, reads, syncReads := 0, 0, 0
	for scan.Scan() {
		var in struct{ Method, Path, Body, Origin, Media, Accept string }
		if json.Unmarshal(scan.Bytes(), &in) != nil {
			t.Fatal("invalid browser message")
		}
		if in.Path == memos {
			if memosReads >= len(memosCodes) || in.Method != "GET" || in.Body != "" || in.Media != "" || in.Accept != "application/json" {
				t.Fatal("unexpected Memos request")
			}
			code := memosCodes[memosReads]
			h := handler
			switch code {
			case 503:
				h = router.MemosBrowserFault(nil)
			case 403:
				h = router.MemosBrowserFault(func() {
					tag, err := db.Pool.Exec(run, "UPDATE sessions SET revoked_at=now() WHERE revoked_at IS NULL")
					if err != nil || tag.RowsAffected() != 1 {
						t.Fatal("Memos session revocation")
					}
				})
			}
			req := httptest.NewRequestWithContext(run, in.Method, origin+in.Path, nil)
			req.AddCookie(cookie)
			req.Header.Set("X-Usecloud-Role", "admin")
			req.Header.Set("Accept", in.Accept)
			req.Header.Set("Origin", in.Origin)
			w := httptest.NewRecorder()
			h.ServeHTTP(w, req)
			if w.Code != code || w.Header().Get("Cache-Control") != "no-store" || strings.Contains(w.Body.String(), "REDACT-ME") {
				t.Fatal("unexpected Memos evidence", memosReads, w.Code)
			}
			memosReads++
			if code == 401 {
				cookie = loginUser("owner")
			}
			send(map[string]any{"status": w.Code, "body": w.Body.String(), "type": w.Header().Get("Content-Type")})
			continue
		}
		if strings.HasPrefix(in.Path, supplyPrefix) {
			if supplyReads >= len(steps) || paperReads != 1 || in.Method != "GET" || in.Accept != "application/json" || in.Body != "" {
				t.Fatal("unexpected report request")
			}
			step := steps[supplyReads]
			if in.Path != supplyPrefix+step.service {
				t.Fatal("wrong selected service")
			}
			if step.code == 403 {
				cookie = loginUser("reader")
			}
			req := httptest.NewRequestWithContext(run, in.Method, origin+in.Path, nil)
			req.AddCookie(cookie)
			req.Header.Set("Accept", in.Accept)
			req.Header.Set("X-Usecloud-Role", "admin")
			w := httptest.NewRecorder()
			router.WithSupplyBrowserFixture("paperless", "webserver", step.scenario).Bind(http.NotFoundHandler()).ServeHTTP(w, req)
			if w.Code != step.code || w.Header().Get("Cache-Control") != "no-store" || strings.Contains(w.Body.String(), "REDACT-ME") {
				t.Fatal("invalid report response", supplyReads, w.Code)
			}
			if step.code == 403 {
				cookie = loginUser("owner")
			}
			supplyReads++
			send(map[string]any{"status": w.Code, "body": w.Body.String(), "type": w.Header().Get("Content-Type")})
			continue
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
				if paperReads == 1 && supplyReads == len(steps) {
					// Reopen after switching back to the owner. Preserve the three legacy probes.
					if in.Body != "" || w.Code != 200 || w.Header().Get("Cache-Control") != "no-store" {
						t.Fatal("owner recheck")
					}
					supplyReads++
					send(map[string]any{"status": w.Code, "body": w.Body.String(), "type": w.Header().Get("Content-Type")})
					continue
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
				cookie = loginUser("owner")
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
	if scan.Err() != nil || cmd.Wait() != nil || memosReads != len(memosCodes) || checks != 2 || reads != 3 || syncReads != 3 || paperReads != 3 || supplyReads != len(steps)+1 {
		t.Fatal("browser contract failed")
	}
	t.Log("SUPPLY_BROWSER_PASS")
	if serve("GET", memos, "", "", "", "application/json").Code != 403 {
		t.Fatal("member received Memos")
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
	if err := db.Pool.QueryRow(ctx, `SELECT NOT EXISTS(SELECT FROM installed_apps) AND NOT EXISTS(SELECT FROM jobs) AND NOT EXISTS(SELECT FROM trusted_release_pins WHERE app_id IN ('jellyfin','syncthing','paperless','memos')) AND NOT EXISTS(SELECT FROM app_permissions)`).Scan(&clean); err != nil || !clean {
		t.Fatal("unexpected admission")
	}
	t.Log("MEMOS_BROWSER_PASS")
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
