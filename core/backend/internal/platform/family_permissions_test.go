//go:build linux

package platform

import (
	"context"
	"encoding/json"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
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
	probe func()
}

func (f familyRuntime) Status(context.Context, registry.Application) string {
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
	})
}
