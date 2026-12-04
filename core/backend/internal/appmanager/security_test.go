package appmanager

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"errors"
	"go.yaml.in/yaml/v3"
	"os"
	"path/filepath"
	"reflect"
	"testing"
	"usecloudos/backend/internal/apppackage"
	"usecloudos/backend/internal/events"
	"usecloudos/backend/internal/registrytest"
)

func signedVersion(t *testing.T, key ed25519.PrivateKey, version string) *apppackage.Package {
	t.Helper()
	directory := t.TempDir()
	m := registrytest.Manifest()
	m.Metadata.Version = version
	raw, _ := yaml.Marshal(m)
	_ = os.WriteFile(filepath.Join(directory, "manifest.yaml"), raw, 0600)
	_ = os.Mkdir(filepath.Join(directory, "backend"), 0700)
	_ = os.WriteFile(filepath.Join(directory, "backend/service"), []byte("test-only native fixture"), 0700)
	data, err := apppackage.Pack(directory)
	if err != nil {
		t.Fatal(err)
	}
	data, err = apppackage.Sign(data, key, "fixture", "Fixture publisher")
	if err != nil {
		t.Fatal(err)
	}
	p, err := apppackage.Inspect(data)
	if err != nil {
		t.Fatal(err)
	}
	return p
}
func TestSignedUpdateRollback(t *testing.T) {
	_, key, _ := ed25519.GenerateKey(rand.Reader)
	ctx := context.Background()
	repo := registrytest.New()
	runtime := &fakeRuntime{failVersion: "0.2.0"}
	m := &Manager{Repository: repo, Runtime: runtime, Bus: events.New(), Root: filepath.Join(t.TempDir(), "apps"), DataRoot: t.TempDir(), ResolveTrust: func(ctx context.Context, p *apppackage.Package) error { p.Trust = "verified"; return nil }}
	old, err := m.Install(ctx, signedVersion(t, key, "0.1.0"), true)
	if err != nil {
		t.Fatal(err)
	}
	if err := m.SetPermission(ctx, old.Manifest.Metadata.ID, "docker.manage", false); err != nil {
		t.Fatal(err)
	}
	old, err = repo.Get(ctx, old.Manifest.Metadata.ID)
	if err != nil {
		t.Fatal(err)
	}
	proof := filepath.Join(old.DataPath, "proof.txt")
	if err := os.WriteFile(proof, []byte("synthetic app data"), 0600); err != nil {
		t.Fatal(err)
	}
	next := signedVersion(t, key, "0.2.0")
	if err := m.Update(ctx, next, false, old.Snapshot()); !errors.Is(err, ErrUpdateRejected) || !runtime.running {
		t.Fatalf("declined update altered service: %v", err)
	}
	if err := m.Update(ctx, next, true, old.Snapshot()); !errors.Is(err, ErrUpdateRolledBack) {
		t.Fatalf("wanted confirmed return: %v", err)
	}
	a, err := repo.Get(ctx, "example")
	if err != nil || a.Manifest.Metadata.Version != "0.1.0" || a.Status != "running" || a.Trust != "verified" {
		t.Fatalf("signed rollback failed: %+v %v", a, err)
	}
	check := func(appVersion string) {
		t.Helper()
		a, err := repo.Get(ctx, old.Manifest.Metadata.ID)
		if err != nil || a.Manifest.Metadata.Version != appVersion || a.DataPath != old.DataPath || !reflect.DeepEqual(a.Grants, old.Grants) {
			t.Fatalf("registry/data/grants mismatch after %s: %v", appVersion, err)
		}
		if current, err := os.Readlink(filepath.Join(m.Root, old.Manifest.Metadata.ID, "current")); err != nil || current != appVersion {
			t.Fatalf("version pointer mismatch: %v", err)
		}
		if data, err := os.ReadFile(proof); err != nil || string(data) != "synthetic app data" {
			t.Fatalf("fixture data changed: %v", err)
		}
	}
	check("0.1.0")
	runtime.failVersion = ""
	if err := m.Update(ctx, next, true, old.Snapshot()); err != nil {
		t.Fatal(err)
	}
	check("0.2.0")
}

func TestUpdateReportsUnconfirmedRecovery(t *testing.T) {
	ctx := context.Background()
	repo := registrytest.New()
	runtime := &fakeRuntime{}
	m := &Manager{Repository: repo, Runtime: runtime, Bus: events.New(), Root: t.TempDir(), DataRoot: t.TempDir(), AllowUnsignedEmbedded: true}
	p := testPackage(t)
	old, err := m.Install(ctx, p, true)
	if err != nil {
		t.Fatal(err)
	}
	runtime.fail = true
	p.Manifest.Metadata.Version = "0.2.0"
	err = m.Update(ctx, p, true, old.Snapshot())
	if !errors.Is(err, ErrUpdateRecoveryRequired) || errors.Is(err, ErrUpdateRolledBack) {
		t.Fatalf("unavailable old service was reported as restored: %v", err)
	}
	a, err := repo.Get(ctx, "example")
	if err != nil || a.Status != "failed" || a.LastError == "" {
		t.Fatalf("missing recovery state: %v", err)
	}
}

func TestRevocationSurvivesUpdateAndTrustDowngrade(t *testing.T) {
	ctx := context.Background()
	repo := registrytest.New()
	runtime := &fakeRuntime{}
	m := &Manager{Repository: repo, Runtime: runtime, Bus: events.New(), Root: filepath.Join(t.TempDir(), "apps"), DataRoot: t.TempDir(), AllowUnsignedEmbedded: true}
	p := testPackage(t)
	a, err := m.Install(ctx, p, true)
	if err != nil {
		t.Fatal(err)
	}
	if err = m.SetPermission(ctx, a.Manifest.Metadata.ID, "docker.manage", false); err != nil {
		t.Fatal(err)
	}
	p.Manifest.Metadata.Version = "0.2.0"
	stops := runtime.stops
	for _, snapshot := range []string{"", a.Snapshot()} {
		if err := m.Update(ctx, p, true, snapshot); !errors.Is(err, ErrUpdateSnapshotChanged) || runtime.stops != stops {
			t.Fatalf("stale review was accepted: %v", err)
		}
		if _, err := os.Stat(filepath.Join(m.Root, a.Manifest.Metadata.ID, "0.2.0")); !os.IsNotExist(err) {
			t.Fatal("stale review staged a package")
		}
	}
	a, _ = repo.Get(ctx, a.Manifest.Metadata.ID)
	if err = m.Update(ctx, p, true, a.Snapshot()); err != nil {
		t.Fatal(err)
	}
	a, _ = repo.Get(ctx, a.Manifest.Metadata.ID)
	if a.Has("docker.manage") {
		t.Fatal("update silently restored revoked capability")
	}
	a.Trust = "verified"
	a.PublisherKey = "existing-trusted-key"
	_ = repo.Save(ctx, a)
	p.Manifest.Metadata.Version = "0.3.0"
	if m.Update(ctx, p, true, a.Snapshot()) == nil {
		t.Fatal("unsigned downgrade accepted")
	}
}
