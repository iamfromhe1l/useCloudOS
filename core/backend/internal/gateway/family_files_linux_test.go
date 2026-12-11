//go:build linux

package gateway

import (
	"context"
	"encoding/json"
	"net"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"testing"
	"time"

	"usecloudos/backend/internal/auth"
	"usecloudos/backend/internal/manifest"
	"usecloudos/backend/internal/registry"
	"usecloudos/backend/internal/registrytest"
)

type familyDirectoryFixture []auth.FamilyMember

func (f familyDirectoryFixture) EligibleMembers(context.Context) ([]auth.FamilyMember, error) {
	return f, nil
}

// All data, roots, principal and directory below are test fixtures. The
// native process listens only on its temporary private Unix socket.
func TestFamilyFilesThroughGateway(t *testing.T) {
	binary := os.Getenv("USECLOUD_TEST_FILES_SERVICE")
	if binary == "" {
		t.Skip("set USECLOUD_TEST_FILES_SERVICE for disposable native fixture")
	}
	root := t.TempDir()
	familyRoot, shared, socketRoot := filepath.Join(root, "family"), filepath.Join(root, "shared"), filepath.Join(root, "run")
	for _, dir := range []string{familyRoot, shared, socketRoot, filepath.Join(familyRoot, "metadata"), filepath.Join(familyRoot, "documents"), filepath.Join(socketRoot, "files")} {
		if err := os.Mkdir(dir, 0700); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.WriteFile(filepath.Join(shared, "shared.txt"), []byte("synthetic shared reference"), 0600); err != nil {
		t.Fatal(err)
	}
	socketPath := filepath.Join(socketRoot, "files", "files.sock")
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	// Use the real explicit preparation entry point rather than seeding
	// metadata JSON by hand. Both invocations use disposable directories.
	prepare := exec.CommandContext(ctx, binary, "--prepare-family")
	prepare.Env = []string{"USECLOUD_FAMILY_ROOT=" + familyRoot}
	if output, err := prepare.CombinedOutput(); err != nil {
		t.Fatalf("prepare fixture: %v: %s", err, output)
	}
	start := func() func() {
		t.Helper()
		cmd := exec.CommandContext(ctx, binary)
		cmd.Env = []string{"USECLOUD_STORAGE_ROOT=" + shared, "USECLOUD_STORAGE_WRITE=1", "USECLOUD_APP_SOCKET=" + socketPath, "USECLOUD_FAMILY_ROOT=" + familyRoot}
		if err := cmd.Start(); err != nil {
			t.Fatal(err)
		}
		done := make(chan error, 1)
		go func() { done <- cmd.Wait() }()
		stopped := false
		t.Cleanup(func() {
			if !stopped {
				_ = cmd.Process.Kill()
				<-done
			}
		})
		deadline := time.Now().Add(5 * time.Second)
		for {
			conn, err := net.DialTimeout("unix", socketPath, 100*time.Millisecond)
			if err == nil {
				conn.Close()
				break
			}
			if time.Now().After(deadline) {
				t.Fatal("fixture socket not ready")
			}
			time.Sleep(25 * time.Millisecond)
		}
		return func() {
			t.Helper()
			if err := cmd.Process.Signal(syscall.SIGTERM); err != nil {
				t.Fatal(err)
			}
			select {
			case err := <-done:
				stopped = true
				if err != nil {
					t.Fatalf("fixture graceful stop: %v", err)
				}
			case <-time.After(5 * time.Second):
				t.Fatal("fixture did not stop")
			}
		}
	}
	stop := start()
	raw, err := os.ReadFile("../../../../apps/files/manifest/manifest.yaml")
	if err != nil {
		t.Fatal(err)
	}
	m, err := manifest.Parse(raw)
	if err != nil {
		t.Fatal(err)
	}
	repository := registrytest.New()
	if err := repository.Save(ctx, registry.Application{Manifest: m, Status: "running", Grants: []string{"storage.shared.read", "storage.shared.write", manifest.FamilyPermission}}); err != nil {
		t.Fatal(err)
	}
	directory := familyDirectoryFixture{
		{ID: "development", Subject: "development-fixture", DisplayName: "Synthetic owner", Generation: "fixture-owner-generation"},
		{ID: "sam", Subject: "sam", DisplayName: "Synthetic member", Generation: "fixture-member-generation"},
	}
	handler := auth.Auth{Development: true}.Protect(Gateway{Repository: repository, SocketRoot: socketRoot, AllowUntrusted: true, FamilyDirectory: directory, FamilyEnabled: true})
	do := func(method, path, body string, status int) string {
		t.Helper()
		req := httptest.NewRequest(method, "http://localhost"+path, strings.NewReader(body))
		req.RemoteAddr = "127.0.0.1:1234"
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		if rec.Code != status {
			t.Fatalf("%s %s: got %d want %d: %s", method, path, rec.Code, status, rec.Body.String())
		}
		return rec.Body.String()
	}
	if got := do("GET", "/api/apps/files/content?path=shared.txt", "", 200); got != "synthetic shared reference" {
		t.Fatal("legacy shared reading changed")
	}
	var folder struct {
		ID string `json:"id"`
	}
	if err := json.Unmarshal([]byte(do("POST", "/api/apps/files/family/folders", `{"name":"Family notes"}`, 201)), &folder); err != nil || folder.ID == "" {
		t.Fatal("folder not created")
	}
	query := "?folder=" + folder.ID
	do("PUT", "/api/apps/files/family/content"+query+"&path=note.txt", "fictional note", 204)
	if got := do("GET", "/api/apps/files/family/content"+query+"&path=note.txt", "", 200); got != "fictional note" {
		t.Fatalf("family read: %q", got)
	}
	if got := do("GET", "/api/apps/files/family/members", "", 200); !strings.Contains(got, "Synthetic member") || strings.Contains(got, "fixture-member-generation") {
		t.Fatal("member picker data")
	}
	do("PUT", "/api/apps/files/family/grants"+query, `{"member":"sam","access":"view"}`, 204)
	if got := do("GET", "/api/apps/files/family/grants"+query, "", 200); !strings.Contains(got, `"active":true`) {
		t.Fatal("confirmed grant")
	}
	// The existing authenticated synthetic principal is temporarily
	// excluded, then explicitly re-enrolled with the same subject.
	original := directory[0]
	directory[0] = auth.FamilyMember{ID: "other", Subject: "other-fictional-account", DisplayName: "Other", Generation: "fixture-other-generation"}
	do("GET", "/api/apps/files/family/folders", "", 403)
	original.Generation = "fixture-owner-renewed-generation"
	directory[0] = original
	if got := do("GET", "/api/apps/files/family/content"+query+"&path=note.txt", "", 200); got != "fictional note" {
		t.Fatalf("re-enrolled owner read: %q", got)
	}
	if got := do("GET", "/api/apps/files/family/grants"+query, "", 200); strings.Contains(got, `"active":true`) || !strings.Contains(got, `"active":false`) {
		t.Fatalf("retired outgoing grant: %s", got)
	}
	do("PUT", "/api/apps/files/family/grants"+query, `{"member":"sam","access":"view"}`, 204)
	if got := do("GET", "/api/apps/files/family/grants"+query, "", 200); !strings.Contains(got, `"active":true`) {
		t.Fatal("explicit new grant")
	}
	do("DELETE", "/api/apps/files/family/grants"+query+"&member=sam", "", 204)
	if got := do("GET", "/api/apps/files/family/grants"+query, "", 200); got != "{\"grants\":[]}\n" {
		t.Fatalf("revoked grant listing %s", got)
	}
	if got := do("GET", "/api/apps/files/content?path=shared.txt", "", 200); got != "synthetic shared reference" {
		t.Fatal("legacy shared data changed")
	}
	// Preserve the exact document and membership epoch across a real
	// Files process restart; no new catalog initialization is performed.
	stop()
	stop = start()
	if got := do("GET", "/api/apps/files/family/content"+query+"&path=note.txt", "", 200); got != "fictional note" {
		t.Fatalf("family document after restart: %q", got)
	}
	if got := do("GET", "/api/apps/files/family/grants"+query, "", 200); got != "{\"grants\":[]}\n" {
		t.Fatalf("revocation after restart: %s", got)
	}
	// The former Shared marker still has exactly the expected bytes.
	if got := do("GET", "/api/apps/files/content?path=shared.txt", "", 200); got != "synthetic shared reference" {
		t.Fatal("Shared storage changed across restart")
	}
	stop()
}
