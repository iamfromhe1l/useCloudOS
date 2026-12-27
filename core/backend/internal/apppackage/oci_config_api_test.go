package apppackage_test

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"go.yaml.in/yaml/v3"
	"usecloudos/backend/internal/appmanager"
	"usecloudos/backend/internal/apppackage"
	"usecloudos/backend/internal/appruntime"
	"usecloudos/backend/internal/auth"
	"usecloudos/backend/internal/events"
	"usecloudos/backend/internal/manifest"
	"usecloudos/backend/internal/platform"
	"usecloudos/backend/internal/registrytest"
)

type createRequest struct {
	Image      string
	Env        []string
	Labels     map[string]string
	HostConfig struct {
		NetworkMode                 string
		RestartPolicy               struct{ Name string }
		Privileged                  bool
		CapDrop, SecurityOpt, Binds []string
		PortBindings                map[string]any
		Mounts                      []struct {
			Type, Source, Target string
			BindOptions          struct{ NonRecursive bool }
		}
	}
}
type recordingEngine struct {
	t                       *testing.T
	creates                 []createRequest
	current                 *createRequest
	running                 bool
	starts                  int
	volumes                 map[string]any
	failRemove, failInspect bool
}

func (e *recordingEngine) RoundTrip(r *http.Request) (*http.Response, error) {
	w := httptest.NewRecorder()
	path := strings.TrimPrefix(r.URL.Path, "/v1.56")
	const container = "/containers/usecloud-app-example"
	switch {
	case r.Method == "GET" && path == "/version":
		fmt.Fprint(w, `{"ApiVersion":"1.56","Os":"linux","Arch":"amd64"}`)
	case r.Method == "GET" && strings.HasPrefix(path, "/images/"):
		json.NewEncoder(w).Encode(map[string]any{"Os": "linux", "Architecture": "amd64", "Config": map[string]any{"Volumes": e.volumes}})
	case r.Method == "GET" && path == container+"/json":
		if e.failInspect {
			w.WriteHeader(500)
			break
		}
		if e.current == nil {
			w.WriteHeader(404)
			break
		}
		mounts := []map[string]any{}
		for _, m := range e.current.HostConfig.Mounts {
			mounts = append(mounts, map[string]any{"Type": m.Type, "Source": m.Source, "Destination": m.Target, "RW": true})
		}
		json.NewEncoder(w).Encode(map[string]any{"Config": e.current, "HostConfig": e.current.HostConfig, "Mounts": mounts, "State": map[string]bool{"Running": e.running}})
	case r.Method == "POST" && path == "/containers/create":
		var p createRequest
		if e.current != nil || r.URL.Query().Get("name") != "usecloud-app-example" || json.NewDecoder(r.Body).Decode(&p) != nil {
			e.t.Fatal("invalid create")
		}
		h := p.HostConfig
		if h.RestartPolicy.Name != "no" || h.NetworkMode != "none" || h.Privileged || !slices.Equal(h.CapDrop, []string{"ALL"}) || !slices.Equal(h.SecurityOpt, []string{"no-new-privileges:true"}) || len(h.Binds)+len(h.PortBindings) > 0 || len(h.Mounts) > 1 {
			e.t.Fatal("unsafe create")
		}
		e.creates = append(e.creates, p)
		e.current = &p
		w.WriteHeader(201)
	case r.Method == "POST" && path == container+"/start" && e.current != nil:
		e.starts++
		e.running = true
		w.WriteHeader(204)
	case r.Method == "POST" && path == container+"/stop":
		e.running = false
		w.WriteHeader(204)
	case r.Method == "DELETE" && path == container && !e.running:
		if e.failRemove {
			w.WriteHeader(500)
			break
		}
		e.current = nil
		w.WriteHeader(204)
	default:
		e.t.Fatalf("unexpected engine request %s %s", r.Method, path)
	}
	return w.Result(), nil
}

func TestConfiguredOCIPackageLifecycle(t *testing.T) {
	public, private, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	key := apppackage.Fingerprint(public)
	fixture := func(version, image, level string) *apppackage.Package {
		m := registrytest.Manifest()
		m.Backend = nil
		m.Metadata.Version = version
		m.Permissions = []string{"storage.app-data"}
		m.Runtime = manifest.Runtime{Type: "container", InternalPort: 8080, Image: "example.invalid/org/service@sha256:" + strings.Repeat(image, 64), Config: &manifest.OCIConfig{DataTarget: "/config", Env: map[string]string{"TZ": "UTC", "LOG_LEVEL": level}}}
		dir := t.TempDir()
		raw, err := yaml.Marshal(m)
		if err != nil {
			t.Fatal(err)
		}
		if err = os.WriteFile(filepath.Join(dir, "manifest.yaml"), raw, 0600); err != nil {
			t.Fatal(err)
		}
		archive, err := apppackage.Pack(dir)
		if err != nil {
			t.Fatal(err)
		}
		signed, err := apppackage.Sign(archive, private, "fixture", "Offline fixture")
		if err != nil {
			t.Fatal(err)
		}
		p, err := apppackage.Inspect(signed)
		if err != nil || p.Trust != "signed" || p.Signature.KeyID != key {
			t.Fatal("signature inspection", err)
		}
		return p
	}
	e := &recordingEngine{t: t}
	runtime := appruntime.OCI{Client: &http.Client{Transport: e}}
	repo := registrytest.New()
	allowed := true
	manager := &appmanager.Manager{Repository: repo, Bus: events.New(), Runtime: runtime, Root: t.TempDir(), DataRoot: t.TempDir(),
		KeyAllowed: func(_ context.Context, id string) bool { return allowed && id == key },
		ResolveTrust: func(_ context.Context, p *apppackage.Package) error {
			if !allowed || p.Signature == nil || p.Signature.KeyID != key || p.Signature.PublisherID != "fixture" {
				return errors.New("not trusted")
			}
			p.Trust = "verified"
			return nil
		}}
	api := platform.HTTP{Manager: manager, Auth: auth.Auth{Development: true}}
	handler := api.Bind(http.NotFoundHandler())
	call := func(method, path string, body []byte, want int) {
		t.Helper()
		r := httptest.NewRequest(method, "http://localhost/api/v1/apps/"+path, bytes.NewReader(body))
		r.RemoteAddr = "127.0.0.1:1234"
		r.Header.Set("Origin", "http://localhost")
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		if w.Code != want || strings.Contains(w.Body.String(), "fixture-sensitive") {
			t.Fatalf("%s %d", path, w.Code)
		}
	}
	ctx := context.Background()
	a := fixture("1.0.0", "a", "warn")
	var invalid bytes.Buffer
	z := zip.NewWriter(&invalid)
	f, err := z.Create("manifest.yaml")
	if err != nil {
		t.Fatal(err)
	}
	bad := a.Manifest
	bad.Runtime.Config = &manifest.OCIConfig{Env: map[string]string{"TZ": "fixture-sensitive"}}
	if err := yaml.NewEncoder(f).Encode(bad); err != nil {
		t.Fatal(err)
	}
	if err := z.Close(); err != nil {
		t.Fatal(err)
	}
	for _, route := range []string{"inspect", "install?confirm=1", "update?confirm=1"} {
		call("POST", route, invalid.Bytes(), 400)
	}
	if _, err := manager.Install(ctx, a, false); err == nil || len(e.creates) > 0 {
		t.Fatal("consent bypassed")
	}
	installed, err := manager.Install(ctx, a, true)
	if err != nil || installed.Status != "running" || e.starts != 1 {
		t.Fatal("install", err)
	}
	verify := func(p *apppackage.Package, level string, mounted bool) {
		t.Helper()
		if e.current == nil || e.current.Image != p.Manifest.Runtime.Image || !slices.Equal(e.current.Env, []string{"LOG_LEVEL=" + level, "TZ=UTC"}) {
			t.Fatal("wrong image or environment")
		}
		mounts := e.current.HostConfig.Mounts
		if !mounted {
			if len(mounts) != 0 {
				t.Fatal("revoked bind")
			}
			return
		}
		if len(mounts) != 1 || mounts[0].Type != "bind" || mounts[0].Source != filepath.Join(manager.DataRoot, "example") || mounts[0].Target != "/config" || !mounts[0].BindOptions.NonRecursive {
			t.Fatal("unexpected bind")
		}
	}
	verify(a, "warn", true)
	call("POST", "example/restart", nil, 204)
	if e.starts != 2 || len(e.creates) != 1 {
		t.Fatal("restart recreated container")
	}
	// Simulate a registry record from before the restricted network gate.
	// Persist both denials while the stopped bridge container survives DELETE.
	original, err := repo.Get(ctx, "example")
	if err != nil {
		t.Fatal(err)
	}
	prior := original
	prior.Manifest.Permissions = []string{"storage.app-data", "network.lan", "network.internet"}
	prior.Grants = prior.Manifest.Permissions
	if err := repo.Save(ctx, prior); err != nil {
		t.Fatal(err)
	}
	e.current.HostConfig.NetworkMode = "bridge"
	e.failRemove = true
	for _, permission := range []string{"network.lan", "network.internet"} {
		if err := manager.SetPermission(ctx, "example", permission, false); err == nil {
			t.Fatal("expected removal failure")
		}
	}
	denied, err := repo.Get(ctx, "example")
	if err != nil || denied.Has("network.lan") || denied.Has("network.internet") || e.current == nil || e.running {
		t.Fatal("revocation did not survive failed removal")
	}
	call("POST", "example/start", nil, 503)
	// Even with a valid declaration and grants, inspect must prevent reuse.
	denied.Manifest = original.Manifest
	if err := repo.Save(ctx, denied); err != nil {
		t.Fatal(err)
	}
	e.failRemove = false
	for _, mode := range []string{"bridge", "host", "default", "", "unknown", "none"} {
		e.current.HostConfig.NetworkMode = mode
		e.failInspect = mode == "none"
		if runtime.Status(ctx, denied) != "failed" {
			t.Fatal("unconfirmed network reported healthy", mode)
		}
		call("POST", "example/start", nil, 503)
		if e.starts != 2 || len(e.creates) != 1 {
			t.Fatal("reused unconfirmed container", mode)
		}
	}
	e.failInspect = false
	if runtime.Status(ctx, denied) != "stopped" {
		t.Fatal("confirmed container unavailable")
	}
	current, _ := repo.Get(ctx, "example")
	b := fixture("1.1.0", "b", "info")
	if err := manager.Update(ctx, b, true, current.Snapshot()); err != nil {
		t.Fatal(err)
	}
	verify(b, "info", true)
	if err := manager.SetPermission(ctx, "example", "storage.app-data", false); err != nil {
		t.Fatal("permission result", err)
	}
	verify(b, "info", false)
	current, _ = repo.Get(ctx, "example")
	if current.Has("storage.app-data") {
		t.Fatal("revocation not persisted")
	}
	if err := manager.Update(ctx, fixture("1.2.0", "c", "error"), true, current.Snapshot()); err != nil {
		t.Fatal(err)
	}
	if len(e.creates) != 4 || len(e.current.HostConfig.Mounts) != 0 {
		t.Fatal("update restored revoked grant")
	}
	if err := manager.SetPermission(ctx, "example", "storage.app-data", true); err != nil {
		t.Fatal("permission result", err)
	}
	if len(e.current.HostConfig.Mounts) != 1 {
		t.Fatal("explicit regrant failed")
	}
	e.volumes = map[string]any{"/config": map[string]any{}}
	if err := manager.SetPermission(ctx, "example", "storage.app-data", false); err == nil {
		t.Fatal("permission result", err)
	}
	current, _ = repo.Get(ctx, "example")
	if current.Has("storage.app-data") || e.current != nil || current.Status != "failed" {
		t.Fatal("unexpected implicit volume on revoke")
	}
	e.volumes = nil
	allowed = false
	call("POST", "example/start", nil, 503)
	if e.starts != 6 || e.current != nil {
		t.Fatal("revoked publisher started")
	}
}
