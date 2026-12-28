//go:build linux

package gateway

import (
	"encoding/json"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"usecloudos/backend/internal/auth"
	"usecloudos/backend/internal/manifest"
	"usecloudos/backend/internal/registry"
	"usecloudos/backend/internal/registrytest"
)

// Called by Backup's TestEntryCopy against its disposable Unix socket.
// The test binary runs in this package's directory for manifest lookup.
func TestBackupEntryReadRevocation(t *testing.T) {
	root := os.Getenv("USECLOUD_TEST_ENTRY_SOCKET_ROOT")
	if root == "" {
		t.Skip("requires Backup TestEntryCopy fixture")
	}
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
		r.Header.Set("X-Usecloud-Permissions", "background.run,storage.shared.read")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	plan := os.Getenv("USECLOUD_TEST_ENTRY_PLAN")
	state := get("state?plan=" + url.QueryEscape(plan))
	var data struct {
		EntryCopyPoints []struct{ Snapshot, Revision string }
	}
	if state.Code != 200 || json.Unmarshal(state.Body.Bytes(), &data) != nil || len(data.EntryCopyPoints) != 1 {
		t.Fatal("missing revision", state.Code)
	}
	point := data.EntryCopyPoints[0]
	route := "restore?" + url.Values{"plan": {plan}, "snapshot": {point.Snapshot}, "revision": {point.Revision}, "source": {"source"}, "entry": {"sub/b & c"}, "size": {"6"}, "file": {"."}, "copy": {"entry"}}.Encode()
	if w := get(route); w.Code != 200 || w.Body.String() != "then\x00\xff" || w.Header().Get("X-Usecloud-Copy-SHA256") == "" {
		t.Fatal("positive control", w.Code)
	}
	app.Grants = []string{"background.run"}
	if err := repo.Save(t.Context(), app); err != nil {
		t.Fatal(err)
	}
	w := get(route)
	if w.Code != 403 || w.Header().Get("Content-Disposition") != "" || w.Header().Get("X-Usecloud-Copy-SHA256") != "" || strings.Contains(w.Body.String(), "then") {
		t.Fatalf("revoked read with cached revision: %d", w.Code)
	}
}
