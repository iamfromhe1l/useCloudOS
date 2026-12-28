//go:build linux

package gateway

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"hash/crc32"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"testing"
	"time"

	"usecloudos/backend/internal/auth"
	"usecloudos/backend/internal/manifest"
	"usecloudos/backend/internal/registry"
	"usecloudos/backend/internal/registrytest"
)

func TestFilesCopyAndSearchThroughGateway(t *testing.T) {
	servicePath := os.Getenv("USECLOUD_TEST_FILES_SERVICE")
	if servicePath == "" {
		t.Skip("USECLOUD_TEST_FILES_SERVICE not set")
	}
	if !filepath.IsAbs(servicePath) {
		t.Fatalf("USECLOUD_TEST_FILES_SERVICE must be absolute: %s", servicePath)
	}

	root, err := os.MkdirTemp("", "uc-files-")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { os.RemoveAll(root) })

	storage := filepath.Join(root, "storage")
	socketRoot := filepath.Join(root, "run")
	if err := os.MkdirAll(storage, 0750); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(socketRoot, "files"), 0750); err != nil {
		t.Fatal(err)
	}

	original := []byte("files copy fixture content\n")
	if err := os.WriteFile(filepath.Join(storage, "original.txt"), original, 0640); err != nil {
		t.Fatal(err)
	}

	socketPath := filepath.Join(socketRoot, "files", "files.sock")
	ctx, stop := context.WithTimeout(context.Background(), 30*time.Second)
	t.Cleanup(stop)
	cmd := exec.CommandContext(ctx, servicePath)
	cmd.Env = []string{
		"USECLOUD_STORAGE_ROOT=" + storage,
		"USECLOUD_APP_SOCKET=" + socketPath,
		"USECLOUD_STORAGE_WRITE=1",
	}
	if err := cmd.Start(); err != nil {
		t.Fatalf("start files service: %v", err)
	}
	t.Cleanup(func() {
		stop()
		_ = cmd.Wait()
	})

	readyCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	for {
		conn, err := net.DialTimeout("unix", socketPath, 200*time.Millisecond)
		if err == nil {
			_ = conn.Close()
			break
		}
		select {
		case <-readyCtx.Done():
			t.Fatalf("files service socket not ready: %v", err)
		case <-time.After(50 * time.Millisecond):
		}
	}

	manifestBytes, err := os.ReadFile("../../../../apps/files/manifest/manifest.yaml")
	if err != nil {
		t.Fatal(err)
	}
	m, err := manifest.Parse(manifestBytes)
	if err != nil {
		t.Fatal(err)
	}

	repository := registrytest.New()
	application := registry.Application{
		Manifest: m,
		Status:   "running",
		Grants:   []string{"storage.shared.read", "storage.shared.write"},
	}
	if err := repository.Save(context.Background(), application); err != nil {
		t.Fatal(err)
	}

	handler := auth.Auth{Development: true}.Protect(Gateway{
		Repository:     repository,
		SocketRoot:     socketRoot,
		AllowUntrusted: true,
	})

	do := func(method, path string, body []byte) *httptest.ResponseRecorder {
		t.Helper()
		request := httptest.NewRequest(method, "http://localhost"+path, bytes.NewReader(body))
		request.RemoteAddr = "127.0.0.1:1234"
		if body != nil {
			request.Header.Set("Content-Type", "application/json")
		}
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, request)
		return recorder
	}

	t.Run("restore copy rechecks the write grant", func(t *testing.T) {
		const route = "/api/apps/files/restore-copy?source=original.txt&target=historical.bin&mode="
		if w := do("POST", route+"preview", nil); w.Code != 200 {
			t.Fatalf("preview: %d", w.Code)
		}
		create := func(want int) {
			t.Helper()
			req := httptest.NewRequest("POST", "http://localhost"+route+"create", bytes.NewBufferString("then"))
			req.RemoteAddr = "127.0.0.1:1234"
			req.Header.Set("X-Usecloud-Copy-SHA256", fmt.Sprintf("%x", sha256.Sum256([]byte("usecloud-copy-v1\x00then"))))
			w := httptest.NewRecorder()
			handler.ServeHTTP(w, req)
			if w.Code != want {
				t.Fatalf("create got %d want %d", w.Code, want)
			}
		}
		revoked := application
		revoked.Grants = []string{"storage.shared.read"}
		if err := repository.Save(ctx, revoked); err != nil {
			t.Fatal(err)
		}
		create(403)
		if _, err := os.Stat(filepath.Join(storage, "historical.bin")); !os.IsNotExist(err) {
			t.Fatal("revoked write published")
		}
		if err := repository.Save(ctx, application); err != nil {
			t.Fatal(err)
		}
		create(201)
		if data, err := os.ReadFile(filepath.Join(storage, "historical.bin")); err != nil || string(data) != "then" {
			t.Fatal("copy differs")
		}
		if err := os.Remove(filepath.Join(storage, "historical.bin")); err != nil {
			t.Fatal(err)
		}
	})
	copyBody := []byte(`{"source":"original.txt","name":"copied.txt"}`)
	if recorder := do("POST", "/api/apps/files/copy", copyBody); recorder.Code != 204 {
		t.Fatalf("copy status %d, want 204", recorder.Code)
	}

	recorder := do("GET", "/api/apps/files/content?path=copied.txt", nil)
	if recorder.Code != 200 {
		t.Fatalf("content status %d, want 200", recorder.Code)
	}
	if !bytes.Equal(recorder.Body.Bytes(), original) {
		t.Fatalf("copied content mismatch: %q", recorder.Body.String())
	}

	actual, err := os.ReadFile(filepath.Join(storage, "original.txt"))
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(actual, original) {
		t.Fatalf("original modified: %q", actual)
	}

	if recorder := do("POST", "/api/apps/files/copy", copyBody); recorder.Code != 409 {
		t.Fatalf("repeat copy status %d, want 409", recorder.Code)
	}
	actual, err = os.ReadFile(filepath.Join(storage, "copied.txt"))
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(actual, original) {
		t.Fatalf("copy overwritten: %q", actual)
	}

	if err := os.Mkdir(filepath.Join(storage, "Archive"), 0700); err != nil {
		t.Fatal(err)
	}
	toFolder := []byte(`{"source":"original.txt","folder":"Archive"}`)
	for _, want := range []int{204, 409} {
		if res := do("POST", "/api/apps/files/copy", toFolder); res.Code != want {
			t.Fatalf("copy to folder: %d want %d", res.Code, want)
		}
	}
	for _, name := range []string{"original.txt", "Archive/original.txt"} {
		res := do("GET", "/api/apps/files/content?path="+name, nil)
		if res.Code != 200 || !bytes.Equal(res.Body.Bytes(), original) {
			t.Fatalf("content mismatch for %s: %d", name, res.Code)
		}
	}
	for _, grant := range []string{"storage.shared.read", "storage.shared.write"} {
		application.Grants = []string{grant}
		if err := repository.Save(context.Background(), application); err != nil {
			t.Fatal(err)
		}
		t.Run("folder archive with "+grant, func(t *testing.T) {
			res := do("POST", "/api/apps/files/archive", []byte(`{"folder":{"path":"Archive","hidden":false}}`))
			h := res.Header()
			if grant != "storage.shared.read" {
				if res.Code != 403 || h.Get("X-Archive-CRC32") != "" || h.Get("X-Archive-Files") != "" {
					t.Fatalf("revoked archive: %d %v", res.Code, h)
				}
				return
			}
			if res.Code != 200 || h.Get("X-Archive-Files") != "1" || h.Get("X-Archive-Folders") != "0" || h.Get("X-Archive-Bytes") != strconv.Itoa(len(original)) || h.Get("Content-Length") != strconv.Itoa(res.Body.Len()) || h.Get("X-Archive-CRC32") != fmt.Sprint(crc32.ChecksumIEEE(res.Body.Bytes())) {
				t.Fatalf("folder archive: %d %v", res.Code, h)
			}
		})
		t.Run("archive with "+grant, func(t *testing.T) {
			body, _ := json.Marshal(map[string]any{"files": []any{map[string]any{"path": "original.txt", "size": len(original)}}})
			res := do("POST", "/api/apps/files/archive", body)
			if grant != "storage.shared.read" {
				if res.Code != 403 {
					t.Fatalf("archive missing read: %d", res.Code)
				}
				return
			}
			if res.Code != 200 || res.Header().Get("Content-Type") != "application/zip" || res.Header().Get("X-Archive-CRC32") == "" || res.Header().Get("Content-Length") == "" {
				t.Fatalf("archive status %d headers %v", res.Code, res.Header())
			}
			z, err := zip.NewReader(bytes.NewReader(res.Body.Bytes()), int64(res.Body.Len()))
			if err != nil || len(z.File) != 1 || z.File[0].Name != "original.txt" {
				t.Fatal("wrong ZIP")
			}
			file, err := z.File[0].Open()
			if err != nil {
				t.Fatal(err)
			}
			defer file.Close()
			data, err := io.ReadAll(file)
			if err != nil || !bytes.Equal(data, original) {
				t.Fatal("archive changed bytes")
			}
		})
		t.Run("search with "+grant, func(t *testing.T) {
			recorder := do("GET", "/api/apps/files/entries?q=COPIED&limit=1", nil)
			if grant == "storage.shared.write" {
				if recorder.Code != http.StatusForbidden {
					t.Fatalf("search without read grant: %d", recorder.Code)
				}
				return
			}
			var result struct {
				Entries []struct{ Name string }
				Total   int
			}
			if err := json.Unmarshal(recorder.Body.Bytes(), &result); err != nil ||
				recorder.Code != http.StatusOK || result.Total != 1 ||
				len(result.Entries) != 1 || result.Entries[0].Name != "copied.txt" {
				t.Fatalf("search via gateway got %d: %s (decode: %v)", recorder.Code, recorder.Body, err)
			}
		})
		if res := do("POST", "/api/apps/files/copy", []byte(`{"source":"copied.txt","folder":"Archive"}`)); res.Code != 403 {
			t.Fatalf("copy to folder with only %s: %d %s", grant, res.Code, res.Body.String())
		}
		if _, err := os.Stat(filepath.Join(storage, "Archive", "copied.txt")); !os.IsNotExist(err) {
			t.Fatalf("unexpected copy after denial: %v", err)
		}
		denied := []byte(`{"source":"original.txt","name":"denied.txt"}`)
		if recorder := do("POST", "/api/apps/files/copy", denied); recorder.Code != http.StatusForbidden {
			t.Fatalf("copy with only %s: status %d, want 403: %s", grant, recorder.Code, recorder.Body.String())
		}
		if _, err := os.Stat(filepath.Join(storage, "denied.txt")); !os.IsNotExist(err) {
			t.Fatalf("destination created despite missing grant: %v", err)
		}
	}
}
