//go:build linux

package gateway

import (
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"usecloudos/backend/internal/auth"
	"usecloudos/backend/internal/manifest"
	"usecloudos/backend/internal/registry"
	"usecloudos/backend/internal/registrytest"
)

// The real manifest gates state and restore differently. Observe exactly what
// the gateway forwards for legacy copies. Entry copies require a live session.
func TestBackupEntryReadRevocation(t *testing.T) {
	root := t.TempDir()
	if err := os.Mkdir(filepath.Join(root, "backup"), 0700); err != nil {
		t.Fatal(err)
	}
	listener, err := net.Listen("unix", filepath.Join(root, "backup", "backup.sock"))
	if err != nil {
		t.Fatal(err)
	}
	service := http.Server{Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		grants := r.Header.Values("X-Usecloud-Permissions")
		if len(grants) != 1 || r.Header.Get("X-Usecloud-User") != "development" {
			t.Error("missing identity or ambiguous permissions")
			w.WriteHeader(500)
			return
		}
		w.Header().Set("X-Observed-Route", r.URL.RequestURI())
		w.Header().Set("X-Observed-Grants", grants[0])
		w.WriteHeader(http.StatusNoContent)
	})}
	go service.Serve(listener)
	defer service.Close()
	raw, err := os.ReadFile(filepath.Join("../../../../apps/backup/manifest", "manifest.yaml"))
	if err != nil {
		t.Fatal(err)
	}
	m, err := manifest.Parse(raw)
	if err != nil {
		t.Fatal(err)
	}
	repo := registrytest.New()
	app := registry.Application{Manifest: m, Status: "running", Grants: []string{"storage.shared.read", "background.run"}}
	if err := repo.Save(t.Context(), app); err != nil {
		t.Fatal(err)
	}
	h := auth.Auth{Development: true}.Protect(Gateway{Repository: repo, SocketRoot: root, AllowUntrusted: true})
	get := func(path string) *httptest.ResponseRecorder {
		r := httptest.NewRequest("GET", "http://localhost/api/apps/backup/"+path, nil)
		r.RemoteAddr = "127.0.0.1:1234"
		r.Header.Add("X-Usecloud-Permissions", "background.run,storage.shared.read")
		r.Header.Add("X-Usecloud-Permissions", "storage.shared.write")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	check := func(route, want string) {
		t.Helper()
		w := get(route)
		if w.Code != http.StatusNoContent || w.Header().Get("X-Observed-Route") != "/"+route || !slices.Equal(w.Header().Values("X-Observed-Grants"), []string{want}) {
			t.Fatalf("%s: status %d, observed grants %q, want %q", route, w.Code, w.Header().Values("X-Observed-Grants"), want)
		}
	}
	const state = "state?plan=example"
	const restore = "restore?copy=1&plan=default&snapshot=snap&source=docs"
	denyEntry := func() {
		t.Helper()
		for route, code := range map[string]int{
			"restore?copy=entry&plan=example&revision=cached&entry=sub%2Ffile": 400,
			strings.TrimPrefix(entryURL, "/api/apps/backup/"):                  403,
		} {
			w := get(route)
			if w.Code != code || w.Header().Get("X-Observed-Route") != "" || w.Header().Get(entryChecksum) != "" || w.Header().Get("Cache-Control") != "no-store" {
				t.Fatal("entry forwarded without protected authority", w.Code)
			}
		}
	}
	denyEntry()
	check(state, "storage.shared.read,background.run")
	check(restore, "storage.shared.read,background.run")
	app.Grants = []string{"background.run"}
	if err := repo.Save(t.Context(), app); err != nil {
		t.Fatal(err)
	}
	if w := get(state); w.Code != http.StatusForbidden || w.Header().Get("X-Observed-Route") != "" {
		t.Fatalf("revoked state: %d", w.Code)
	}
	denyEntry()
	// The legacy single-file route still reaches Backup without the revoked grant.
	check(restore, "background.run")
}
