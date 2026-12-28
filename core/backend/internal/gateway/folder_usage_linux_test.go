package gateway

import (
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"usecloudos/backend/internal/auth"
	"usecloudos/backend/internal/manifest"
	"usecloudos/backend/internal/registry"
	"usecloudos/backend/internal/registrytest"
)

func TestFilesFolderUsageGrant(t *testing.T) {
	raw, err := os.ReadFile("../../../../apps/files/manifest/manifest.yaml")
	if err != nil {
		t.Fatal(err)
	}
	m, err := manifest.Parse(raw)
	if err != nil {
		t.Fatal(err)
	}
	root := t.TempDir()
	if err := os.Mkdir(filepath.Join(root, "files"), 0700); err != nil {
		t.Fatal(err)
	}
	listener, err := net.Listen("unix", filepath.Join(root, "files", "files.sock"))
	if err != nil {
		t.Fatal(err)
	}
	server := http.Server{Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.RequestURI != "/folder-usage?path=selected" || r.Header.Get("X-Usecloud-User") != "development" || r.Header.Get("X-Usecloud-Permissions") != "storage.shared.read" || len(r.Header.Values("X-Usecloud-Permissions")) != 1 {
			t.Error("unexpected upstream request")
		}
		w.WriteHeader(204)
	})}
	go server.Serve(listener)
	defer server.Close()
	repo := registrytest.New()
	h := auth.Auth{Development: true}.Protect(Gateway{Repository: repo, SocketRoot: root, AllowUntrusted: true})
	for _, grant := range []string{"storage.shared.read", "storage.shared.write"} {
		if err := repo.Save(t.Context(), registry.Application{Manifest: m, Status: "running", Grants: []string{grant}}); err != nil {
			t.Fatal(err)
		}
		r := httptest.NewRequest("GET", "http://localhost/api/apps/files/folder-usage?path=selected", nil)
		r.RemoteAddr = "127.0.0.1:1234"
		r.Header.Set("X-Usecloud-Permissions", "storage.shared.write,storage.shared.read")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		want := 403
		if grant == "storage.shared.read" {
			want = 204
		}
		if w.Code != want {
			t.Fatalf("%s: %d", grant, w.Code)
		}
	}
}
