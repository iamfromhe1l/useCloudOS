package retainedreview

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"go.yaml.in/yaml/v3"
	"usecloudos/backend/internal/apppackage"
	"usecloudos/backend/internal/manifest"
	"usecloudos/backend/internal/registry"
	"usecloudos/backend/internal/registrytest"
)

const id = "memosfixture"

func must(t *testing.T, e error) {
	t.Helper()
	if e != nil {
		t.Fatal(e)
	}
}
func refuse(t *testing.T, e error) {
	t.Helper()
	if !errors.Is(e, ErrUnconfirmed) {
		t.Fatalf("expected unconfirmed, got %v", e)
	}
}

type release struct {
	raw []byte
	pin Pin
}

func (v release) pkg(t *testing.T) *apppackage.Package {
	t.Helper()
	p, e := apppackage.Inspect(v.raw)
	must(t, e)
	return p
}
func signed(t *testing.T, key ed25519.PrivateKey, version, digit string) release {
	t.Helper()
	m := registrytest.Manifest()
	m.Metadata.ID, m.Metadata.Version = id, version
	image := "registry.invalid/memosfixture@sha256:" + strings.Repeat(digit, 64)
	m.Runtime = manifest.Runtime{Type: "container", Image: image, InternalPort: 5230}
	m.Backend, m.Frontend = nil, nil
	m.Permissions = []string{"storage.app-data"}
	dir := t.TempDir()
	data, e := yaml.Marshal(m)
	must(t, e)
	must(t, os.WriteFile(filepath.Join(dir, "manifest.yaml"), data, 0600))
	raw, e := apppackage.Pack(dir)
	must(t, e)
	raw, e = apppackage.Sign(raw, key, "pilot", "Fixture publisher")
	must(t, e)
	parsed, e := apppackage.Inspect(raw)
	must(t, e)
	sum := sha256.Sum256(raw)
	return release{raw, Pin{id, version, image, apppackage.Fingerprint(key.Public().(ed25519.PublicKey)), hex.EncodeToString(sum[:]), parsed.Signature.Digest}}
}

type authority struct {
	*registrytest.Repository
	trusted string
	revoked bool
}

func (a *authority) ResolveTrust(_ context.Context, p *apppackage.Package) error {
	if a.revoked || p.Signature == nil || p.Signature.KeyID != a.trusted {
		return ErrUnconfirmed
	}
	p.Trust = "verified"
	return nil
}

func TestContinuity(t *testing.T) {
	ctx := t.Context()
	_, key, e := ed25519.GenerateKey(rand.Reader)
	must(t, e)
	v := signed(t, key, "1.0.0", "1")
	db := &authority{Repository: registrytest.New(), trusted: v.pin.Key}
	root := t.TempDir()
	dir := filepath.Join(root, id)
	r, e := Begin(ctx, db, root, v.raw, v.pin)
	must(t, e)
	defer r.Close()
	must(t, os.Mkdir(dir, 0700))
	_, e = Begin(ctx, db, root, v.raw, v.pin)
	refuse(t, e)
	p := v.pkg(t)
	now := time.Now().UTC()
	row := registry.Application{Manifest: p.Manifest, DataPath: dir, InstalledAt: now, UpdatedAt: now, Digest: p.Digest, PackageBytes: p.SizeBytes, ContentDigest: p.Signature.Digest, PublisherKey: p.Signature.KeyID, PublisherName: p.Signature.PublisherName, Trust: "verified", Grants: p.Manifest.Permissions, Status: "running"}
	save := func(a registry.Application) { must(t, db.Save(ctx, a)) }
	observe := func() error { return r.Observe(ctx, db, v.raw, v.pin, row.Snapshot(), true) }
	for _, change := range []func(*registry.Application){
		func(a *registry.Application) { a.Grants = nil },
		func(a *registry.Application) { a.PublisherRevoked = true },
		func(a *registry.Application) { a.DataPath = root },
		func(a *registry.Application) { a.Manifest.Runtime.Image = "other" },
		func(a *registry.Application) { a.ContentDigest = "unknown" },
	} {
		bad := row
		change(&bad)
		save(bad)
		refuse(t, observe())
	}
	save(row)
	must(t, observe())
	check := func() error { return r.CheckRetained(ctx, db, v.raw, v.pin, row.Snapshot()) }
	refuse(t, check())
	must(t, db.Delete(ctx, id))
	db.revoked = true
	refuse(t, check())
	db.revoked = false
	cancelled, cancel := context.WithCancel(ctx)
	cancel()
	refuse(t, r.CheckRetained(cancelled, db, v.raw, v.pin, row.Snapshot()))
	must(t, os.Chmod(dir, 0751))
	refuse(t, check())
	must(t, os.Chmod(dir, 0700))
	must(t, check())
	save(row)
	refuse(t, r.Observe(ctx, db, v.raw, v.pin, row.Snapshot(), false))
	must(t, db.Delete(ctx, id))
	must(t, os.Rename(dir, dir+".old"))
	must(t, os.Mkdir(dir, 0700))
	refuse(t, check())
	must(t, os.Remove(dir))
	must(t, os.Symlink(dir+".old", dir))
	refuse(t, check())
	r.Close()
	refuse(t, check())
}
