//go:build linux

package platform

import (
	"context"
	"encoding/json"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"usecloudos/backend/internal/appmanager"
	"usecloudos/backend/internal/manifest"
	"usecloudos/backend/internal/registry"
)

type familyRuntime struct {
	appmanager.Runtime
	probe  func()
	second func()
}

func (f familyRuntime) Status(_ context.Context, app registry.Application) string {
	if f.second != nil && app.Manifest.Metadata.ID == "second" {
		f.second()
	}
	if f.probe != nil {
		f.probe()
	}
	return "running"
}

func TestFamilyEffectivePermissions(t *testing.T) {
	withCandidateHTTP(t, func(h HTTP, exec func(string)) {
		h.Manager.Runtime = familyRuntime{}
		h.SocketRoot = t.TempDir()
		dir := filepath.Join(h.SocketRoot, "files")
		if err := os.Mkdir(dir, 0700); err != nil {
			t.Fatal(err)
		}
		l, err := net.Listen("unix", filepath.Join(dir, "files.sock"))
		if err != nil {
			t.Fatal(err)
		}
		srv := &http.Server{Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path != "/family/folders" || r.Header.Get("X-Usecloud-Family-Identity") == "" {
				w.WriteHeader(400)
				return
			}
			w.WriteHeader(204)
		})}
		go srv.Serve(l)
		defer srv.Close()
		raw, err := os.ReadFile("../../../../apps/files/manifest/manifest.yaml")
		if err != nil {
			t.Fatal(err)
		}
		m, err := manifest.Parse(raw)
		if err != nil {
			t.Fatal(err)
		}
		exec("INSERT INTO publisher_keys(key_id,publisher_id,publisher_name,public_key,trusted,source) VALUES ('fixture','sample','sample','synthetic',true,'test')")
		exec("INSERT INTO users(id,username,password_hash,role) SELECT 'reader','reader',password_hash,'user' FROM users WHERE id='owner'")
		app := registry.Application{Manifest: m, Status: "running", Trust: "verified", Digest: "fixture", ContentDigest: "contents", PublisherKey: "fixture", InstalledAt: time.Now(), UpdatedAt: time.Now()}
		save := func(grants ...string) {
			app.Grants = grants
			if err := h.Database.Save(t.Context(), app); err != nil {
				t.Fatal(err)
			}
		}
		const family = manifest.FamilyPermission
		save(family, "storage.shared.read", "storage.shared.write")
		h.FamilyEnabled = true
		handler := h.Bind(http.NotFoundHandler())
		login := httptest.NewRequest("POST", h.Auth.Origin+"/api/v1/login", strings.NewReader(`{"username":"reader","password":"synthetic-test-only"}`))
		// Isolate this household from the process-wide per-peer login limit.
		login.RemoteAddr = "192.0.2.194:1234"
		login.Header.Set("Origin", h.Auth.Origin)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, login)
		if len(rec.Result().Cookies()) == 0 {
			t.Fatalf("login %d", rec.Code)
		}
		get := func(path string) *httptest.ResponseRecorder {
			req := httptest.NewRequest("GET", h.Auth.Origin+path, nil)
			req.AddCookie(rec.Result().Cookies()[0])
			w := httptest.NewRecorder()
			handler.ServeHTTP(w, req)
			return w
		}
		check := func(name string, status int, want ...string) {
			t.Helper()
			w := get("/api/v1/apps")
			route := get("/api/apps/files/family/folders")
			var body struct{ Applications []registry.Application }
			if w.Header().Get("Cache-Control") != "no-store" || w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &body) != nil || len(body.Applications) != 1 || strings.Contains(w.Body.String(), "reader") || strings.Contains(w.Body.String(), strings.Repeat("a", 64)) {
				t.Fatalf("%s list %d", name, w.Code)
			}
			got := body.Applications[0].EffectivePermissions
			if got == nil || !slices.Equal(got, want) || route.Code != status {
				t.Errorf("%s effective=%v route=%d want %v/%d", name, got, route.Code, want, status)
			}
		}
		enroll := func() { exec("INSERT INTO household_memberships(user_id,generation) VALUES ('reader',repeat('a',64))") }
		check("unlisted", 403, "storage.shared.read")
		enroll()
		check("member", 204, family, "storage.shared.read")
		h.FamilyEnabled = false
		handler = h.Bind(http.NotFoundHandler())
		check("disabled", 403, "storage.shared.read")
		h.FamilyEnabled = true
		handler = h.Bind(http.NotFoundHandler())
		save("storage.shared.read")
		check("no grant", 403, "storage.shared.read")
		save(family)
		exec("UPDATE users SET role='admin' WHERE id='reader'")
		check("admin member", 204, family)
		exec("DELETE FROM household_memberships")
		check("admin excluded", 403)
		exec("UPDATE users SET role='user' WHERE id='reader'")
		check("user excluded", 403)
		enroll()
		app.Status = "stopped"
		save(family)
		check("stopped", 503)
		app.Status = "running"
		save(family)
		exec("UPDATE publisher_keys SET revoked_at=now()")
		check("revoked", 403)
		exec("UPDATE publisher_keys SET revoked_at=NULL")
		check("restored", 204, family)
		h.Manager.Runtime = familyRuntime{probe: func() { save("storage.shared.read") }}
		check("revoked during runtime probe", 403)
		h.Manager.Runtime = familyRuntime{}
		save(family)
		if err := os.Chmod(dir, 0755); err != nil {
			t.Fatal(err)
		}
		check("unsafe socket directory", 503)
		if err := os.Chmod(dir, 0700); err != nil {
			t.Fatal(err)
		}
		check("available", 204, family)
		exec("ALTER TABLE household_memberships RENAME TO unavailable")
		check("unavailable", 403)
		exec("ALTER TABLE unavailable RENAME TO household_memberships")
		t.Run("folder rights", func(t *testing.T) {
			if os.Getenv("USECLOUD_TEST_FILES_SERVICE") == "" {
				t.Skip("requires disposable Files service")
			}
			exec("INSERT INTO household_memberships(user_id,generation) VALUES ('owner',repeat('b',64))")
			testFamilyActions(t, h, rec.Result().Cookies()[0])
			exec("DELETE FROM household_memberships WHERE user_id='owner'")
		})
		// List orders Files before the second probe. Hold that probe until
		// the independent mutation has committed.
		second := app
		second.Manifest.Metadata.ID = "second"
		second.Grants = nil
		second.Manifest.Permissions = nil
		second.Manifest.Backend = nil
		if err := h.Database.Save(t.Context(), second); err != nil {
			t.Fatal(err)
		}
		late := func(name string, change func(), gatewayStatus int) {
			t.Helper()
			entered, release := make(chan struct{}), make(chan struct{})
			h.Manager.Runtime = familyRuntime{second: func() { close(entered); <-release }}
			done := make(chan *httptest.ResponseRecorder, 1)
			go func() { done <- get("/api/v1/apps") }()
			func() {
				defer close(release)
				select {
				case <-entered:
					change()
				case <-time.After(5 * time.Second):
					t.Fatal("second probe not entered")
				}
			}()
			w := <-done
			var body struct{ Applications []registry.Application }
			if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &body) != nil || len(body.Applications) != 2 || body.Applications[0].Manifest.Metadata.ID != "files" {
				t.Fatal("expected Files and second app")
			}
			got := body.Applications[0].EffectivePermissions
			route := get("/api/apps/files/family/folders")
			if got == nil || len(got) != 0 || route.Code != gatewayStatus {
				t.Errorf("%s: effective=%v route=%d want []/%d", name, got, route.Code, gatewayStatus)
			}
		}
		late("excluded", func() { exec("DELETE FROM household_memberships") }, 403)
		enroll()
		late("grant revoked", func() { save("storage.shared.read") }, 403)
		save(family)
		late("session revoked", func() { exec("UPDATE sessions SET revoked_at=now() WHERE user_id='reader'") }, 401)

	})
}

// Use a separate socket root so the blocking-probe cases retain their fixture.
func testFamilyActions(t *testing.T, h HTTP, reader *http.Cookie) {
	binary := os.Getenv("USECLOUD_TEST_FILES_SERVICE")
	// Emit only a fixed step and a status code, never the request or response.
	step, observed := "fixture", 0
	t.Cleanup(func() {
		if t.Failed() {
			t.Logf("family-step %s status %d", step, observed)
		}
	})
	h.SocketRoot = t.TempDir()
	root := filepath.Join(h.SocketRoot, "family")
	shared := filepath.Join(h.SocketRoot, "shared")
	for _, dir := range []string{root, filepath.Join(root, "metadata"), filepath.Join(root, "documents"), shared, filepath.Join(h.SocketRoot, "files")} {
		if err := os.Mkdir(dir, 0700); err != nil {
			t.Fatal(err)
		}
	}
	step = "prepare"
	prepare := exec.CommandContext(t.Context(), binary, "--prepare-family")
	prepare.Env = []string{"USECLOUD_FAMILY_ROOT=" + root}
	if err := prepare.Run(); err != nil {
		t.Fatal(err)
	}
	socket := filepath.Join(h.SocketRoot, "files", "files.sock")
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	cmd := exec.CommandContext(ctx, binary)
	cmd.Env = []string{"USECLOUD_FAMILY_ROOT=" + root, "USECLOUD_STORAGE_ROOT=" + shared, "USECLOUD_APP_SOCKET=" + socket}
	step = "start"
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	defer func() { cancel(); cmd.Wait() }()
	step = "socket"
	if len(socket) >= 108 {
		step = "socket-too-long"
	}
	deadline := time.Now().Add(5 * time.Second)
	for {
		conn, err := net.DialTimeout("unix", socket, 100*time.Millisecond)
		if err == nil {
			conn.Close()
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("Files socket unavailable")
		}
		time.Sleep(20 * time.Millisecond)
	}
	handler := h.Bind(http.NotFoundHandler())
	call := func(label string, cookie *http.Cookie, method, path, body string, status int) *httptest.ResponseRecorder {
		t.Helper()
		step, observed = label, 0
		req := httptest.NewRequest(method, h.Auth.Origin+path, strings.NewReader(body))
		req.RemoteAddr = "192.0.2.195:1234"
		req.Header.Set("Origin", h.Auth.Origin)
		if cookie != nil {
			req.AddCookie(cookie)
		}
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, req)
		observed = w.Code
		if w.Code != status {
			t.Fatalf("%s: got %d want %d", label, w.Code, status)
		}
		return w
	}
	owner := call("login", nil, "POST", "/api/v1/login", `{"username":"owner","password":"synthetic-test-only"}`, 200).Result().Cookies()[0]
	const base = "/api/apps/files/family/"
	recipient := func(label string, actor *http.Cookie) string {
		var picker struct{ Members []struct{ ID string } }
		result := call(label, actor, "GET", base+"members", "", 200)
		if json.Unmarshal(result.Body.Bytes(), &picker) != nil || len(picker.Members) != 1 || picker.Members[0].ID == "" {
			t.Fatal("expected one eligible recipient")
		}
		return picker.Members[0].ID
	}
	readerID, ownerID := recipient("owner-picker", owner), recipient("reader-picker", reader)
	var folder struct{ ID string }
	w := call("create", owner, "POST", base+"folders", `{"name":"Notes"}`, 201)
	if json.Unmarshal(w.Body.Bytes(), &folder) != nil || folder.ID == "" {
		t.Fatal("folder")
	}
	q := "?folder=" + folder.ID
	grants := base + "grants" + q
	note := base + "content" + q + "&path=note.txt"
	other := base + "content" + q + "&path=new.txt"
	call("upload", owner, "PUT", note, "original", 204)
	call("overwrite", owner, "PUT", note, "overwrite", 409)
	call("private-read", reader, "GET", note, "", 403)
	call("grant-view", owner, "PUT", grants, `{"member":"`+readerID+`","access":"view"}`, 204)
	if call("view-read", reader, "GET", note, "", 200).Body.String() != "original" {
		t.Fatal("view")
	}
	call("view-upload", reader, "PUT", other, "new", 403)
	call("view-mkdir", reader, "POST", base+"directories"+q, `{"path":"draft"}`, 403)
	call("view-grants", reader, "GET", grants, "", 403)
	call("grant-edit", owner, "PUT", grants, `{"member":"`+readerID+`","access":"edit"}`, 204)
	call("edit-mkdir", reader, "POST", base+"directories"+q, `{"path":"draft"}`, 204)
	call("edit-upload", reader, "PUT", other, "new", 204)
	call("edit-overwrite", reader, "PUT", note, "overwrite", 409)
	call("edit-grant", reader, "PUT", grants, `{"member":"`+ownerID+`","access":"view"}`, 403)
	call("edit-revoke", reader, "DELETE", grants+"&member="+ownerID, "", 403)
	call("revoke", owner, "DELETE", grants+"&member="+readerID, "", 204)
	call("revoked-read", reader, "GET", other, "", 403)
	if call("owner-read", owner, "GET", other, "", 200).Body.String() != "new" {
		t.Fatal("owner")
	}
}
