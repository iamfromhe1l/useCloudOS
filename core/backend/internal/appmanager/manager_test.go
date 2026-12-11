package appmanager

import (
	"context"
	"errors"
	"go.yaml.in/yaml/v3"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"usecloudos/backend/internal/apppackage"
	"usecloudos/backend/internal/events"
	"usecloudos/backend/internal/manifest"
	"usecloudos/backend/internal/registry"
	"usecloudos/backend/internal/registrytest"
)

type fakeRuntime struct {
	fail        bool
	failVersion string
	running     bool
	stops       int
	started     []string
}

func (f *fakeRuntime) Start(_ context.Context, app registry.Application) error {
	if f.fail || app.Manifest.Metadata.Version == f.failVersion {
		return errors.New("crash")
	}
	f.started = append(f.started, app.Manifest.Runtime.Image)
	f.running = true
	return nil
}
func (f *fakeRuntime) Stop(context.Context, registry.Application) error {
	f.stops++
	f.running = false
	return nil
}
func (f *fakeRuntime) Remove(context.Context, registry.Application) error { return nil }
func (f *fakeRuntime) Status(context.Context, registry.Application) string {
	if f.running {
		return "running"
	}
	return "stopped"
}
func testPackage(t *testing.T) *apppackage.Package {
	t.Helper()
	dir := t.TempDir()
	raw, _ := yaml.Marshal(registrytest.Manifest())
	_ = os.WriteFile(filepath.Join(dir, "manifest.yaml"), raw, 0644)
	_ = os.Mkdir(filepath.Join(dir, "backend"), 0755)
	_ = os.WriteFile(filepath.Join(dir, "backend/service"), []byte("test"), 0755)
	data, err := apppackage.Pack(dir)
	if err != nil {
		t.Fatal(err)
	}
	p, err := apppackage.Inspect(data)
	if err != nil {
		t.Fatal(err)
	}
	return p
}
func TestInstallUninstallDataAndTrust(t *testing.T) {
	ctx := context.Background()
	repository := registrytest.New()
	runtime := &fakeRuntime{}
	fixtureRoot := t.TempDir()
	m := &Manager{Repository: repository, Runtime: runtime, Bus: events.New(), Root: filepath.Join(fixtureRoot, "apps"), DataRoot: filepath.Join(fixtureRoot, "app-data")}
	familyRoot := filepath.Join(fixtureRoot, "family")
	if err := os.Mkdir(familyRoot, 0700); err != nil {
		t.Fatal(err)
	}
	familyDocument := filepath.Join(familyRoot, "synthetic-document.txt")
	if err := os.WriteFile(familyDocument, []byte("retained independent fixture"), 0600); err != nil {
		t.Fatal(err)
	}
	p := testPackage(t)
	if _, err := m.Install(ctx, p, false); err == nil {
		t.Fatal("no consent")
	}
	if _, err := m.Install(ctx, p, true); err == nil {
		t.Fatal("unsigned embedded accepted")
	}
	m.AllowUnsignedEmbedded = true
	app, err := m.Install(ctx, p, true)
	if err != nil || app.Status != "running" {
		t.Fatalf("install %v", err)
	}
	if _, err = m.Install(ctx, p, true); err == nil {
		t.Fatal("duplicate accepted")
	}
	_ = os.WriteFile(filepath.Join(app.DataPath, "keep"), []byte("data"), 0644)
	if err = m.Uninstall(ctx, "../oops", false); err == nil {
		t.Fatal("unsafe id")
	}
	if err = m.Uninstall(ctx, "example", false); err != nil {
		t.Fatal(err)
	}
	if _, err = os.Stat(filepath.Join(app.DataPath, "keep")); err != nil {
		t.Fatal("data removed")
	}
	if _, err = repository.Get(ctx, "example"); !errors.Is(err, registry.ErrNotFound) {
		t.Fatal("registry not removed")
	}
	if _, err = m.Install(ctx, p, true); err != nil {
		t.Fatal(err)
	}
	if err = m.Uninstall(ctx, "example", true); err != nil {
		t.Fatal(err)
	}
	if _, err = os.Stat(app.DataPath); !os.IsNotExist(err) {
		t.Fatal("purge did not remove data")
	}
	if contents, err := os.ReadFile(familyDocument); err != nil || string(contents) != "retained independent fixture" {
		t.Fatal("independent family contour changed during app-data purge")
	}
}
func TestCrashIsIsolated(t *testing.T) {
	m := &Manager{Repository: registrytest.New(), Runtime: &fakeRuntime{fail: true}, Bus: events.New(), Root: t.TempDir(), DataRoot: t.TempDir(), AllowUnsignedEmbedded: true}
	a, err := m.Install(context.Background(), testPackage(t), true)
	if err != nil || a.Status != "failed" {
		t.Fatalf("crash isolation: %s %v", a.Status, err)
	}
}

func TestUpdateRollbackAndRetry(t *testing.T) {
	ctx := context.Background()
	repo := registrytest.New()
	runtime := &fakeRuntime{}
	manager := &Manager{Repository: repo, Runtime: runtime, Bus: events.New(), Root: t.TempDir(), DataRoot: t.TempDir(), AllowUnsignedEmbedded: true}
	pkg := testPackage(t)
	old, err := manager.Install(ctx, pkg, true)
	if err != nil {
		t.Fatal(err)
	}
	pkg.Manifest.Metadata.Version = "0.2.0"
	runtime.failVersion = "0.2.0"
	if err := manager.Update(ctx, pkg, true, old.Snapshot()); err == nil {
		t.Fatal("bad update succeeded")
	}
	previous, err := repo.Get(ctx, "example")
	if err != nil || previous.Manifest.Metadata.Version != "0.1.0" || previous.Status != "running" {
		t.Fatal("old version was not restored")
	}
	runtime.failVersion = ""
	if err := manager.Update(ctx, pkg, true, old.Snapshot()); err != nil {
		t.Fatal(err)
	}
	current, _ := repo.Get(ctx, "example")
	if current.Manifest.Metadata.Version != "0.2.0" {
		t.Fatal("new version not saved")
	}
}

// containerPackage builds a real .usecloud archive from a test-created directory
// with a container runtime pinned to image and no backend/frontend executables.
func containerPackage(t *testing.T, id, version, image string) *apppackage.Package {
	t.Helper()
	m := registrytest.Manifest()
	m.Metadata.ID, m.Metadata.Version = id, version
	m.Runtime = manifest.Runtime{Type: "container", Image: image, InternalPort: 8080}
	m.Backend, m.Frontend = nil, nil
	m.Permissions = []string{"storage.app-data"}
	raw, err := yaml.Marshal(m)
	if err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	if err = os.WriteFile(filepath.Join(dir, "manifest.yaml"), raw, 0644); err != nil {
		t.Fatal(err)
	}
	data, err := apppackage.Pack(dir)
	if err != nil {
		t.Fatal(err)
	}
	p, err := apppackage.Inspect(data)
	if err != nil {
		t.Fatal(err)
	}
	if p.Manifest.Runtime.Type != "container" || p.Manifest.Runtime.Image != image || p.Manifest.Backend != nil || p.Manifest.Frontend != nil {
		t.Fatal("inspected package changed the container runtime")
	}
	return p
}

// TestContainerPackageLifecycle exercises install, stop/start, upgrade and
// uninstall of pinned OCI packages against a synthetic filesystem and
// in-memory registry with a recording fake runtime (no real Engine).
func TestContainerPackageLifecycle(t *testing.T) {
	ctx := context.Background()
	const id = "ocictl"
	const prefix = "registry.invalid/ocictl@sha256:"
	pinA, pinB := prefix+strings.Repeat("1", 64), prefix+strings.Repeat("2", 64)
	pkgA := containerPackage(t, id, "1.0.0", pinA)
	pkgB := containerPackage(t, id, "1.1.0", pinB)
	repo := registrytest.New()
	runtime := &fakeRuntime{}
	m := &Manager{Repository: repo, Runtime: runtime, Bus: events.New(), Root: filepath.Join(t.TempDir(), "apps"), DataRoot: t.TempDir(), AllowUnsignedEmbedded: true}

	app, err := m.Install(ctx, pkgA, true)
	if err != nil {
		t.Fatalf("install A: %v", err)
	}
	if app.Status != "running" || len(runtime.started) != 1 || runtime.started[0] != pinA {
		t.Fatalf("install did not start exact A pin: %v", runtime.started)
	}
	const payload = "app-owned-bytes"
	statePath := filepath.Join(app.DataPath, "state")
	if err = os.WriteFile(statePath, []byte(payload), 0600); err != nil {
		t.Fatal(err)
	}
	expectData := func(stage string) {
		t.Helper()
		got, err := os.ReadFile(statePath)
		if err != nil || string(got) != payload {
			t.Fatalf("%s changed app-owned bytes: %q, err=%v", stage, got, err)
		}
	}
	if err = m.Action(ctx, id, "stop"); err != nil {
		t.Fatalf("stop: %v", err)
	}
	if err = m.Action(ctx, id, "start"); err != nil {
		t.Fatalf("start: %v", err)
	}
	if len(runtime.started) != 2 || runtime.started[1] != pinA {
		t.Fatalf("restart did not reuse pin A: %v", runtime.started)
	}

	expectData("restart")
	installed, err := repo.Get(ctx, id)
	if err != nil {
		t.Fatal(err)
	}
	if err = m.Update(ctx, pkgB, true, installed.Snapshot()); err != nil {
		t.Fatalf("upgrade: %v", err)
	}
	if len(runtime.started) != 3 || runtime.started[2] != pinB {
		t.Fatalf("upgrade did not start exact B pin: %v", runtime.started)
	}
	upgraded, err := repo.Get(ctx, id)
	if err != nil {
		t.Fatal(err)
	}
	if upgraded.Manifest.Metadata.Version != "1.1.0" || upgraded.Manifest.Runtime.Image != pinB ||
		upgraded.DataPath != app.DataPath || !upgraded.Has("storage.app-data") {
		t.Fatal("registry did not persist the updated pin or keep the original data boundary")
	}
	expectData("update")
	if err = m.Uninstall(ctx, id, false); err != nil {
		t.Fatalf("uninstall: %v", err)
	}
	if _, err = repo.Get(ctx, id); !errors.Is(err, registry.ErrNotFound) {
		t.Fatal("registration not removed")
	}
	expectData("uninstall")
}
