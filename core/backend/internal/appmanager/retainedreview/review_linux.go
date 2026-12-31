// Package retainedreview compares offline lifecycle observations for a
// signed single-container fixture. It grants no authority to mount or install.
package retainedreview

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"time"

	"golang.org/x/sys/unix"
	"usecloudos/backend/internal/apppackage"
	"usecloudos/backend/internal/manifest"
	"usecloudos/backend/internal/registry"
)

var ErrUnconfirmed = errors.New("retained application ownership unconfirmed")

// Pin comes from independent review, never from an untrusted reinstall request.
type Pin struct{ ID, Version, Image, Key, Archive, Content string }

type Authority interface {
	Get(context.Context, string) (registry.Application, error)
	ResolveTrust(context.Context, *apppackage.Package) error
}

func inspect(ctx context.Context, a Authority, raw []byte, pin Pin) (*apppackage.Package, error) {
	if ctx.Err() != nil || a == nil || len(raw) > apppackage.MaxArchiveBytes {
		return nil, ErrUnconfirmed
	}
	p, err := apppackage.Inspect(slices.Clone(raw))
	if err != nil || p.Signature == nil {
		return nil, ErrUnconfirmed
	}
	m := p.Manifest
	actual := Pin{m.Metadata.ID, m.Metadata.Version, m.Runtime.Image, p.Signature.KeyID, p.Digest, p.Signature.Digest}
	if actual != pin || !manifest.ValidID(pin.ID) || !manifest.NamedImagePin(pin.Image) ||
		m.Runtime.Type != "container" || m.Runtime.Config != nil || m.Backend != nil || m.Frontend != nil ||
		!slices.Equal(m.Permissions, []string{"storage.app-data"}) ||
		a.ResolveTrust(ctx, p) != nil || p.Trust != "verified" || ctx.Err() != nil {
		return nil, ErrUnconfirmed
	}
	return p, nil
}

// Review is single-use and serialized by the fixture owner. Open directory
// descriptors retain inode identity across a registry reconnect, not a reboot.
type Review struct {
	root                      string
	uid, gid                  uint32
	parent, dir               *os.File
	pin                       Pin
	installed                 time.Time
	revision                  string
	sealed, removed, complete bool
}

func (r *Review) Close() {
	if r.dir != nil {
		r.dir.Close()
		r.dir = nil
	}
	if r.parent != nil {
		r.parent.Close()
		r.parent = nil
	}
}

func open(base int, path string, flags uint64) (*os.File, error) {
	fd, e := unix.Openat2(base, path, &unix.OpenHow{Flags: unix.O_PATH | unix.O_CLOEXEC | unix.O_DIRECTORY, Resolve: unix.RESOLVE_NO_SYMLINKS | flags})
	if e != nil {
		return nil, e
	}
	return os.NewFile(uintptr(fd), "review"), nil
}
func child(parent *os.File, id string) (*os.File, error) {
	return open(int(parent.Fd()), id, unix.RESOLVE_BENEATH|unix.RESOLVE_NO_XDEV)
}
func same(a, b *os.File) bool {
	x, e := a.Stat()
	y, f := b.Stat()
	return e == nil && f == nil && os.SameFile(x, y)
}

// Begin requires an absent row AND absent data directory before the first
// installation. There is intentionally no constructor from surviving bytes.
func Begin(ctx context.Context, a Authority, root string, raw []byte, pin Pin) (*Review, error) {
	if !filepath.IsAbs(root) || filepath.Clean(root) != root || root == "/" {
		return nil, ErrUnconfirmed
	}
	if _, e := inspect(ctx, a, raw, pin); e != nil {
		return nil, ErrUnconfirmed
	}
	if _, e := a.Get(ctx, pin.ID); !errors.Is(e, registry.ErrNotFound) {
		return nil, ErrUnconfirmed
	}
	parent, e := open(unix.AT_FDCWD, root, 0)
	if e != nil {
		return nil, ErrUnconfirmed
	}
	existing, e := child(parent, pin.ID)
	if existing != nil {
		existing.Close()
	}
	if !errors.Is(e, unix.ENOENT) || ctx.Err() != nil {
		parent.Close()
		return nil, ErrUnconfirmed
	}
	return &Review{parent: parent, root: root, pin: pin}, nil
}

func (r *Review) currentDir() (*os.File, error) {
	parent, e := open(unix.AT_FDCWD, r.root, 0)
	if e != nil {
		return nil, ErrUnconfirmed
	}
	defer parent.Close()
	if !same(parent, r.parent) {
		return nil, ErrUnconfirmed
	}
	dir, e := child(parent, r.pin.ID)
	if e != nil {
		return nil, ErrUnconfirmed
	}
	var st unix.Stat_t
	if unix.Fstat(int(dir.Fd()), &st) != nil || st.Mode&0027 != 0 ||
		r.dir != nil && (!same(dir, r.dir) || r.uid != st.Uid || r.gid != st.Gid) {
		dir.Close()
		return nil, ErrUnconfirmed
	}
	return dir, nil
}

// Observe records a confirmed running installation or update. On the last
// observation before removal, seal the exact release and reviewed revision.
// After sealing, only a new registration of that same package may conclude it.
func (r *Review) Observe(ctx context.Context, a Authority, raw []byte, p Pin, revision string, seal bool) error {
	if r == nil || r.parent == nil || r.complete || p.ID != r.pin.ID || p.Key != r.pin.Key ||
		((r.dir == nil || r.sealed) && p != r.pin) || r.sealed && (seal || !r.removed) {
		return ErrUnconfirmed
	}
	pkg, e := inspect(ctx, a, raw, p)
	if e != nil {
		return e
	}
	row, e := a.Get(ctx, p.ID)
	if e != nil || row.Snapshot() != revision || row.Status != "running" || row.PublisherRevoked ||
		row.Trust != "verified" || row.PublisherKey != p.Key || row.PublisherName != pkg.Signature.PublisherName ||
		row.Digest != p.Archive || row.ContentDigest != p.Content || row.PackageBytes != pkg.SizeBytes ||
		!reflect.DeepEqual(row.Manifest, pkg.Manifest) || !slices.Equal(row.Grants, pkg.Manifest.Permissions) ||
		row.DataPath != filepath.Join(r.root, p.ID) || row.InstalledAt.IsZero() || row.UpdatedAt.Before(row.InstalledAt) {
		return ErrUnconfirmed
	}
	if r.sealed {
		if !row.InstalledAt.After(r.installed) || revision == r.revision {
			return ErrUnconfirmed
		}
	} else if r.dir != nil && !row.InstalledAt.Equal(r.installed) {
		return ErrUnconfirmed
	}
	dir, e := r.currentDir()
	if e != nil {
		return e
	}
	defer dir.Close()
	if a.ResolveTrust(ctx, pkg) != nil || pkg.Trust != "verified" {
		return ErrUnconfirmed
	}
	again, e := a.Get(ctx, p.ID)
	if e != nil || !reflect.DeepEqual(again, row) || ctx.Err() != nil {
		return ErrUnconfirmed
	}
	pinned, e := r.currentDir()
	if e != nil {
		return e
	}
	if !same(dir, pinned) {
		pinned.Close()
		return ErrUnconfirmed
	}
	if r.dir == nil {
		var st unix.Stat_t
		if unix.Fstat(int(pinned.Fd()), &st) != nil {
			pinned.Close()
			return ErrUnconfirmed
		}
		r.uid, r.gid = st.Uid, st.Gid
		r.dir = pinned
	} else {
		pinned.Close()
	}
	r.pin, r.revision, r.installed = p, revision, row.InstalledAt
	r.complete, r.sealed = r.sealed, seal
	return nil
}

// CheckRetained compares a removed registration's evidence before simulated
// reinstall. A missing row alone never demonstrates ownership.
func (r *Review) CheckRetained(ctx context.Context, a Authority, raw []byte, p Pin, revision string) error {
	if r != nil {
		r.removed = false
	}
	if r == nil || r.parent == nil || r.dir == nil || !r.sealed || r.complete || p != r.pin || revision != r.revision {
		return ErrUnconfirmed
	}
	pkg, e := inspect(ctx, a, raw, p)
	if e != nil {
		return e
	}
	if _, e := a.Get(ctx, p.ID); !errors.Is(e, registry.ErrNotFound) || ctx.Err() != nil {
		return ErrUnconfirmed
	}
	dir, e := r.currentDir()
	if e != nil {
		return e
	}
	dir.Close()
	if a.ResolveTrust(ctx, pkg) != nil || pkg.Trust != "verified" || ctx.Err() != nil {
		return ErrUnconfirmed
	}
	if _, e := a.Get(ctx, p.ID); !errors.Is(e, registry.ErrNotFound) || ctx.Err() != nil {
		return ErrUnconfirmed
	}
	final, e := r.currentDir()
	if e != nil {
		return e
	}
	final.Close()
	r.removed = true
	return nil
}
