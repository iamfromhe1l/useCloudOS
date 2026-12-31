package gateway

import (
	"bytes"
	"context"
	"crypto/sha256"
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
		t.Run("protected", func(t *testing.T) { protectedComparison(t, dsn, compareURL) })
		t.Run("protected-verify", func(t *testing.T) { protectedComparison(t, dsn, compareURL+"&verify=private") })
		t.Run("protected-folder-plan", func(t *testing.T) { protectedComparison(t, dsn, folderPlanURL) })
		t.Run("protected-search", func(t *testing.T) { protectedComparison(t, dsn, searchURL) })
		t.Run("protected-entry", func(t *testing.T) { protectedComparison(t, dsn, entryURL) })
		t.Run("protected-diff", func(t *testing.T) { protectedComparison(t, dsn, diffURL) })
		t.Run("protected-subtree", func(t *testing.T) { protectedComparison(t, dsn, subtreeURL) })
	}
}

func protectedComparison(t *testing.T, dsn, target string) {
	preview := target == folderPlanURL
	pinnedJSON := target == searchURL || preview
	metadataJSON := searchJSON
	if preview {
		metadataJSON = folderPlanJSON
	}
	entry := target == entryURL
	subtree := target == subtreeURL
	verify := strings.Contains(target, "&verify=")
	internal := compareInternal
	var archive, outside, badPadding []byte
	if entry {
		internal = "/restore"
	}
	if pinnedJSON {
		internal = searchInternal
		if preview {
			internal = folderPlanInternal
		}
		outside = []byte(strings.Replace(metadataJSON, "docs", "other", 1))
	}
	diff := target == diffURL
	if diff {
		internal = diffInternal
		outside = []byte(strings.Replace(diffJSON, "docs", "other", 1))
	}
	if subtree {
		internal = subtreeInternal
		archive = testSubtree(t, "Photos/", "Photos/текст")
		badPadding = corruptSubtreePAXPadding(t, archive)
		outside = testSubtree(t, "Others/", "Others/текст")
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
		// The login limiter is process-wide, even across isolated test databases.
		if pinnedJSON {
			r.RemoteAddr = "192.0.2.63:12345"
			if preview {
				r.RemoteAddr = "192.0.2.64:12345"
			}
		}
		if entry {
			r.RemoteAddr = "192.0.2.62:12345"
		}
		if diff {
			r.RemoteAddr = "192.0.2.61:12345"
		}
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
	if _, ok := m.RequiredPermission("GET", diffInternal); ok {
		t.Fatal("private diff exposed")
	}
	repo := db
	_, err = db.Pool.Exec(ctx, "INSERT INTO publisher_keys(key_id,publisher_id,publisher_name,public_key,trusted,source) VALUES ('fixture','sample','sample','fixture',true,'test')")
	must(err)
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
		if r.URL.Path == "/restore" && (!entry || r.URL.Query().Get("copy") != "entry") {
			w.WriteHeader(204)
			return
		}
		if r.URL.Path != internal || r.Header.Get("Cookie") != "" || r.Header.Get("X-Usecloud-User") != "owner" || r.Header.Get("X-Usecloud-Permissions") != "storage.shared.read,background.run" || r.Header.Get("X-Spoof") != "" {
			t.Error("invalid rewritten request")
		}
		expected := httptest.NewRequest("GET", target, nil).URL.Query()
		if entry && (r.URL.Query().Get("size") == "0" || r.URL.Query().Get("size") == "8388608") {
			expected.Set("size", r.URL.Query().Get("size"))
		}
		if (subtree || diff || entry || pinnedJSON) && (r.URL.RawQuery != expected.Encode() || r.Header.Get("Authorization") != "" || len(r.Header.Values("X-Usecloud-Permissions")) != 1) {
			t.Error("unexpected staged request")
		}
		if entry && expected.Get("size") != "7" {
			size, _ := strconv.Atoi(expected.Get("size"))
			payload := bytes.Repeat([]byte{0xab}, size)
			w.Header().Set("Content-Length", strconv.Itoa(size))
			w.Header().Set("Content-Type", "application/octet-stream")
			w.Header().Set(entryChecksum, fmt.Sprintf("%x", sha256.Sum256(append([]byte("usecloud-copy-v1\x00"), payload...))))
			w.Write(payload)
			return
		}
		var st stage
		select {
		case st = <-stages:
		default:
			t.Error("unexpected staging")
			w.WriteHeader(500)
			return
		}
		if st.mode == "cancel" {
			if pinnedJSON {
				w.Header().Set("Content-Type", "application/json")
				w.Header().Set("Content-Length", strconv.Itoa(len(metadataJSON)))
				w.Write([]byte(metadataJSON[:40]))
			} else {
				w.Header().Set("Content-Length", "7")
				w.Header().Set("Content-Type", "application/octet-stream")
				w.Header().Set(entryChecksum, entryDigest([]byte("private")))
				w.Write([]byte("priv"))
			}
			w.(http.Flusher).Flush()
			close(st.ready)
			select {
			case <-r.Context().Done():
			case <-time.After(5 * time.Second):
				t.Error("upstream still running")
			}
			close(st.release)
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
		if entry {
			w.Header().Set("Content-Type", "application/octet-stream")
			w.Header().Set(entryChecksum, entryDigest([]byte("private")))
		}
		if subtree {
			w.Header().Set("Content-Type", "application/x-tar")
			if st.mode != "stream" && st.mode != "trailer" && st.mode != "old" && st.mode != "redirect" {
				w.Header().Set("Content-Length", strconv.Itoa(len(archive)))
			}
		}
		if strings.HasPrefix(st.mode, "error-") {
			code, _ := strconv.Atoi(strings.TrimPrefix(st.mode, "error-"))
			http.Error(w, "private", code)
			return
		}
		switch st.mode {
		case "partial":
			w.WriteHeader(206)
		case "encoded":
			w.Header().Set("Content-Encoding", "identity")
		case "bad-checksum":
			w.Header().Set(entryChecksum, compareRevision)
		case "double-checksum":
			w.Header().Add(entryChecksum, entryDigest([]byte("private")))
		case "wrong-length":
			w.Write([]byte("private!"))
			return
		case "wrong-type":
			if entry {
				w.Header().Set("Content-Type", "text/plain")
				break
			}
			w.Header().Set("Content-Type", "application/octet-stream")
		case "truncated":
			w.Header().Set("Content-Length", strconv.Itoa(len(archive)+512))
		case "pax-padding":
			_, _ = w.Write(badPadding)
			return
		case "trailing":
			w.Header().Set("Content-Length", strconv.Itoa(len(archive)+512))
			_, _ = w.Write(archive)
			_, _ = w.Write(make([]byte, 512))
			return
		case "total-over":
			_, _ = w.Write([]byte(mixedDiffSizes(1<<28, 1<<28, 1<<28, 1<<28, 1)))
			return
		case "empty-change":
			_, _ = w.Write([]byte(mixedDiffSizes(1, 1, 0, 0, 1)))
			return
		case "outside":
			_, _ = w.Write(outside)
			return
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
			bound := maxComparisonBody
			if subtree {
				bound = maxSubtreeBody
			}
			w.Header().Set("Content-Length", strconv.Itoa(bound+1))
			w.WriteHeader(200)
			return
		case "malformed":
			_, _ = w.Write([]byte("{}"))
			return
		}
		if entry {
			w.Write([]byte("private"))
			return
		}
		if subtree {
			_, _ = w.Write(archive)
			return
		}
		if pinnedJSON {
			w.Write([]byte(metadataJSON))
			return
		}
		if diff {
			_, _ = w.Write([]byte(diffJSON))
			return
		}
		if verify && st.mode != "legacy-page" {
			if r.URL.Query().Get("verify") != "private" {
				t.Error("missing name")
			}
			_, _ = w.Write([]byte(verifyJSON(time.Now())))
			return
		}
		_, _ = w.Write([]byte(compareJSON))
	})}
	go srv.Serve(listener)
	defer srv.Close()
	g := Gateway{SearchDB: db, SocketRoot: root, Repository: repo, CompareSession: a.CurrentAdminSessionDeadline, KeyAllowed: db.KeyAllowed, CompareSnapshot: db.BackupComparisonSnapshot}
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
	check := func(t *testing.T, w *httptest.ResponseRecorder, want int) {
		t.Helper()
		if entry && want != 204 {
			if want == 200 && w.Header().Get("Cache-Control") != "no-store" {
				t.Fatal("cacheable entry")
			}
			if want == 200 {
				if w.Code != 200 || w.Body.String() != "private" || w.Header().Get(entryChecksum) != entryDigest(w.Body.Bytes()) || w.Header().Get("X-Leak") != "" {
					t.Fatal("bad entry", w.Code)
				}
				return
			}
			if len(w.Header().Values(entryChecksum)) != 0 || w.Header().Get("Content-Disposition") != "" || strings.Contains(w.Body.String(), "private") {
				t.Fatal("entry leaked")
			}
		}
		if pinnedJSON && want == 200 {
			if w.Code != 200 || w.Body.String() != metadataJSON || w.Header().Get("Cache-Control") != "no-store" || w.Header().Get("Content-Type") != "application/json" || w.Header().Get("X-Leak") != "" || w.Header().Get(entryChecksum) != "" {
				t.Fatal("invalid metadata response", w.Code)
			}
			return
		}
		if pinnedJSON && want >= 400 && (strings.Contains(w.Body.String(), "directories") || strings.Contains(w.Body.String(), "matches") || strings.Contains(w.Body.String(), "docs") || strings.Contains(w.Body.String(), "private") || w.Header().Get(entryChecksum) != "") {
			t.Fatal("metadata leaked")
		}
		if diff && want == 200 {
			if w.Code != 200 || w.Body.String() != diffJSON || w.Header().Get("Content-Type") != "application/json" || w.Header().Get("Content-Length") != strconv.Itoa(len(diffJSON)) || w.Header().Get("X-Content-Type-Options") != "nosniff" || w.Header().Get("Cache-Control") != "no-store" || w.Header().Get("Content-Disposition") != "" || w.Header().Get("X-Leak") != "" {
				t.Fatal("invalid diff", w.Code)
			}
			return
		}
		if subtree && want == 200 {
			if w.Code != 200 || w.Body.String() != string(archive) || w.Header().Get("Content-Disposition") != "attachment; filename=snapshot-folder.tar" || w.Header().Get("Content-Type") != "application/x-tar" || w.Header().Get("Content-Length") != strconv.Itoa(len(archive)) || w.Header().Get("Cache-Control") != "no-store" || w.Header().Get("X-Content-Type-Options") != "nosniff" || w.Header().Get("X-Leak") != "" {
				t.Fatal("invalid folder download", w.Code)
			}
			return
		}
		if subtree && want >= 400 && (strings.Contains(w.Body.String(), "Photos") || strings.Contains(w.Body.String(), "Others") || strings.Contains(w.Body.String(), "текст") || strings.Contains(w.Body.String(), "ustar") || w.Header().Get("Content-Disposition") != "") {
			t.Fatal("released archive")
		}
		if w.Code != want || w.Header().Get("X-Leak") != "" && want != 204 || want == 200 && (!verify && w.Body.String() != compareJSON || verify && !validComparisonResponse(w.Body.Bytes(), httptest.NewRequest("GET", target, nil).URL.Query(), time.Time{})) || want >= 400 && (diff && (strings.Contains(w.Body.String(), "changes") || strings.Contains(w.Body.String(), "summary")) || strings.Contains(w.Body.String(), "observedAt") || strings.Contains(w.Body.String(), "private") || strings.Contains(w.Body.String(), "entries") || strings.Contains(w.Body.String(), "currentSize")) {
			t.Fatalf("response %d want %d or leaked metadata", w.Code, want)
		}
	}
	if diff {
		for _, route := range []string{diffInternal, "/internal%2Frestore-diff-v1", "/%69nternal/restore-diff-v1"} {
			check(t, do(a.Protect(g), "/api/apps/backup"+route, cookie), 403)
		}
		for _, extra := range []string{"snapshot=snap", "subtree=Photos", "compare=1", "diff=1"} {
			check(t, do(a.Protect(g), target+"&"+extra, cookie), 400)
		}
	}
	if pinnedJSON {
		for _, route := range []string{folderPlanInternal, "/internal%2Frestore-folder-plan-v1", searchInternal, "/internal%2Frestore-search-v1", "/%69nternal/restore-search-v1"} {
			check(t, do(a.Protect(g), "/api/apps/backup"+route, cookie), 403)
		}
		for _, extra := range []string{"search=1", "q=x", "diff=1", "verify=a", "copy=entry", "browse=1", "pick=x", "subtree=Photos"} {
			check(t, do(a.Protect(g), target+"&"+extra, cookie), 400)
		}
		for _, bad := range []string{"Search=1", "%73earch=1", "q=x", "search=%zz", "SEARCH=1&Q=x"} {
			check(t, do(a.Protect(g), "/api/apps/backup/restore?"+bad, cookie), 400)
		}
		missing := g
		missing.SearchDB = nil
		check(t, do(a.Protect(missing), target, cookie), 403)
	}
	if entry || pinnedJSON {
		// A live ordinary user can read state but never exercise background.run.
		_, err := db.Pool.Exec(ctx, "UPDATE users SET role='user' WHERE id='owner'")
		must(err)
		denied := do(a.Protect(g), target, cookie)
		check(t, denied, 403)
		if denied.Header().Get("Cache-Control") != "no-store" {
			t.Fatal("cacheable refusal")
		}
		_, err = db.Pool.Exec(ctx, "UPDATE users SET role='admin' WHERE id='owner'")
		must(err)
	}
	if entry {
		for _, size := range []int{0, maxEntryBytes} {
			w := do(a.Protect(g), strings.Replace(target, "size=7", "size="+strconv.Itoa(size), 1), cookie)
			if w.Code != 200 || w.Header().Get("Content-Length") != strconv.Itoa(size) || w.Header().Get(entryChecksum) != entryDigest(w.Body.Bytes()) || !bytes.Equal(w.Body.Bytes(), bytes.Repeat([]byte{0xab}, size)) {
				t.Fatal("entry boundary", size, w.Code)
			}
		}
	}
	if entry || pinnedJSON {
		t.Run("cancel", func(t *testing.T) {
			ctx, cancel := context.WithCancel(ctx)
			defer cancel()
			r := httptest.NewRequestWithContext(ctx, "GET", "http://localhost"+target, nil)
			r.AddCookie(cookie)
			w := httptest.NewRecorder()
			st := stage{make(chan struct{}), make(chan struct{}), "cancel"}
			stages <- st
			done := make(chan struct{})
			go func() { defer close(done); a.Protect(g).ServeHTTP(w, r) }()
			await := func(ch chan struct{}) {
				t.Helper()
				select {
				case <-ch:
				case <-time.After(6 * time.Second):
					t.Fatal("cancel timeout")
				}
			}
			await(st.ready)
			cancel()
			await(done)
			await(st.release)
			check(t, w, 503)
			if bytes.Contains(w.Body.Bytes(), []byte("priv")) {
				t.Fatal("partial response")
			}
		})
	}
	if entry {
		check(t, do(a.Protect(g), target+"&copy=1", cookie), 400)
		check(t, do(a.Protect(g), "/api/apps/backup/restore?plan=default&source=docs&snapshot=snap&copy=1", cookie), 204)
		check(t, do(a.Protect(g), strings.Replace(target, "size=7", "size=8388609", 1), cookie), 413)
	}
	if subtree {
		for _, route := range []string{subtreeInternal, "/internal%2Frestore-subtree-v1", "/%69nternal/restore-subtree-v1"} {
			check(t, do(a.Protect(g), "/api/apps/backup"+route, cookie), 403)
		}
		check(t, do(a.Protect(g), "/api/apps/backup/restore?subtree=Photos", cookie), 400)
		check(t, do(a.Protect(g), target+"&compare=1", cookie), 400)
		check(t, do(a.Protect(g), "/api/apps/backup/restore?file=.&pick=a", cookie), 204)
	}
	check(t, do(a.Protect(g), "/api/apps/backup/restore?verify=private", cookie), 400)
	check(t, do(a.Protect(g), "/api/apps/backup"+compareInternal, cookie), 403)
	check(t, do(a.Protect(g), "/api/apps/backup/restore?browse=1", cookie), 204)
	check(t, do(a.Protect(g), "/api/apps/backup/restore?compare=%zz&browse=1", cookie), 400)
	check(t, do(a.Protect(g), compareURL+"&trial=1", cookie), 400)
	check(t, do(a.Protect(g), compareURL+"&compare=1", cookie), 400)
	unverified := g
	unverified.CompareSession = nil
	check(t, do(a.Protect(unverified), target, cookie), 403)
	untrusted := g
	untrusted.CompareSnapshot = nil
	check(t, do(a.Protect(untrusted), target, cookie), 403)
	// Hold the second successful session read after it has obtained its
	// evidence. No sleeps: commit each change before returning that evidence.
	for _, change := range []string{"unchanged", "read", "run", "revision", "publisher", "session", "blocked-registry"} {
		t.Run("during-session-"+change, func(t *testing.T) {
			must(repo.Save(ctx, app))
			paused, resume := make(chan struct{}), make(chan struct{})
			testGateway := g
			calls := 0
			testGateway.CompareSession = func(ctx context.Context) (auth.SessionGeneration, time.Time, bool) {
				gen, until, valid := a.CurrentAdminSessionDeadline(ctx)
				calls++
				if calls == 2 {
					close(paused)
					select {
					case <-resume:
					case <-ctx.Done():
						return auth.SessionGeneration{}, time.Time{}, false
					}
				}
				return gen, until, valid
			}
			st := stage{make(chan struct{}), make(chan struct{}), "ok"}
			close(st.release)
			stages <- st
			done := make(chan *httptest.ResponseRecorder, 1)
			go func() { done <- do(a.Protect(testGateway), target, cookie) }()
			select {
			case <-paused:
			case w := <-done:
				t.Fatalf("no second validation: %d", w.Code)
			case <-time.After(5 * time.Second):
				t.Fatal("no second validation")
			}
			changed := app
			want := 403
			exec := func(sql string) { _, err := db.Pool.Exec(ctx, sql); must(err) }
			switch change {
			case "unchanged":
				want = 200
			case "read":
				changed.Grants = []string{"background.run"}
			case "run":
				changed.Grants = []string{"storage.shared.read"}
			case "revision":
				changed.UpdatedAt = changed.UpdatedAt.Add(time.Second)
			case "publisher":
				exec("UPDATE publisher_keys SET revoked_at=now()")
				defer exec("UPDATE publisher_keys SET revoked_at=NULL")
			case "blocked-registry":
				// This schema belongs only to this test. Hold the final read past
				// the authority deadline; no response bytes may escape on timeout.
				tx, err := db.Pool.Begin(ctx)
				must(err)
				defer tx.Rollback(ctx)
				_, err = tx.Exec(ctx, "LOCK TABLE installed_apps IN ACCESS EXCLUSIVE MODE")
				must(err)
			case "session":
				exec("UPDATE users SET role='user'")
				defer exec("UPDATE users SET role='admin'")
			}
			if change != "blocked-registry" && (!pinnedJSON || change == "read" || change == "run" || change == "revision") {
				must(repo.Save(ctx, changed))
			}
			close(resume)
			check(t, <-done, want)
		})
	}
	modes := []string{"ok", "old", "redirect", "early", "stream", "trailer", "oversize", "malformed", "read", "run", "reinstall", "publisher", "revision", "repository", "role", "expired", "rotate", "logout", "db"}
	if entry {
		modes = append([]string{"bad-checksum", "double-checksum", "wrong-length", "wrong-type", "partial", "encoded", "truncated", "error-409", "error-413", "error-422"}, modes...)
	}
	if subtree {
		modes = append([]string{"partial", "encoded", "wrong-type", "outside", "truncated", "pax-padding", "trailing"}, modes...)
	}
	if diff {
		modes = append([]string{"partial", "encoded", "wrong-type", "outside", "truncated", "total-over", "empty-change", "error-400", "error-401", "error-403", "error-409", "error-413", "error-422", "error-504", "error-429"}, modes...)
	}
	if pinnedJSON {
		modes = append([]string{"partial", "encoded", "wrong-type", "outside", "truncated", "error-400", "error-409", "error-413", "error-422", "error-504", "error-429", "regrant", "retrust", "resave"}, modes...)
	}
	if verify {
		modes = append([]string{"legacy-page"}, modes...)
	}
	for _, mode := range modes {
		t.Run(mode, func(t *testing.T) {
			must(repo.Save(ctx, app))
			st := stage{make(chan struct{}), make(chan struct{}), mode}
			stages <- st
			done := make(chan *httptest.ResponseRecorder, 1)
			go func(c *http.Cookie) { done <- do(a.Protect(g), target, c) }(cookie)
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
			case "error-400", "error-401", "error-403", "error-409", "error-413", "error-422", "error-504":
				want, _ = strconv.Atoi(strings.TrimPrefix(mode, "error-"))
			case "error-429":
				want = 503
			case "ok":
				want = 200
			case "old":
				want = 404
				if diff || pinnedJSON {
					want = 503
				}
			case "bad-checksum", "double-checksum", "wrong-length", "total-over", "empty-change", "partial", "encoded", "wrong-type", "outside", "truncated", "pax-padding", "trailing", "legacy-page", "redirect", "early", "stream", "trailer", "oversize", "malformed":
				want = 503
			case "read":
				changed.Grants = []string{"background.run"}
			case "run":
				changed.Grants = []string{"storage.shared.read"}
			case "regrant":
				exec("UPDATE app_permissions SET granted=false WHERE permission='storage.shared.read'")
				exec("UPDATE app_permissions SET granted=true WHERE permission='storage.shared.read'")
			case "retrust":
				exec("UPDATE publisher_keys SET trusted=false")
				exec("UPDATE publisher_keys SET trusted=true")
			case "resave":
				exec("UPDATE installed_apps SET record=record")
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
			if mode != "repository" && mode != "db" && (!pinnedJSON || mode == "read" || mode == "run" || mode == "reinstall" || mode == "publisher" || mode == "revision") {
				must(repo.Save(ctx, changed))
			}
			close(st.release)
			check(t, <-done, want)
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

func verifyJSON(at time.Time) string {
	return `{"plan":"default","snapshot":"snap","source":"docs","revision":"` + compareRevision + `","folder":"","after":"","name":"private","status":"match","observedAt":"` + at.UTC().Format(time.RFC3339Nano) + `"}`
}

func TestVerificationWire(t *testing.T) {
	request := func(suffix string) *http.Request { return httptest.NewRequest("GET", compareURL+suffix, nil) }
	for _, bad := range []string{"", "/", "a/b", "..", "%2e", "a%25", "a%5cb", ".upload-x", "%ff", "x&verify=y", "x&copy=entry", "x&folder=.upload-dir", "x&after=a/b", strings.Repeat("x", 256)} {
		if validComparisonQuery(request("&verify=" + bad)) {
			t.Fatal(bad)
		}
	}
	r := request("&verify=private")
	if !validComparisonQuery(r) {
		t.Fatal("valid request")
	}
	q := r.URL.Query()
	now := time.Now()
	raw := verifyJSON(now)
	for _, status := range []string{"match", "different", "unknown"} {
		if !validComparisonResponse([]byte(strings.Replace(raw, "match", status, 1)), q, now) {
			t.Fatal(status)
		}
	}
	for _, bad := range []string{compareJSON, verifyJSON(now.Add(-time.Second)), verifyJSON(now.Add(time.Hour)), strings.Replace(raw, "private", "other", 1), strings.Replace(raw, "match", "same_size", 1), strings.Replace(raw, "docs", "other", 1), strings.Replace(raw, "snap\"", "other\"", 1), strings.Replace(raw, compareRevision, "wrong", 1), strings.Replace(raw, "{", `{"status":"match",`, 1), strings.Replace(raw, "{", `{"sha256":"secret",`, 1)} {
		if validComparisonResponse([]byte(bad), q, now) {
			t.Fatal("invalid response accepted")
		}
	}
}
