package appmanager

import (
	"context"
	"errors"
	"log/slog"
	"os"
	"path/filepath"
	"sync"
	"time"

	"usecloudos/backend/internal/apppackage"
	"usecloudos/backend/internal/events"
	"usecloudos/backend/internal/manifest"
	"usecloudos/backend/internal/registry"
)

type Runtime interface {
	Start(context.Context, registry.Application) error
	Stop(context.Context, registry.Application) error
	Status(context.Context, registry.Application) string
	Remove(context.Context, registry.Application) error
}
type Manager struct {
	Repository            registry.Repository
	Runtime               Runtime
	Bus                   *events.Bus
	Root, DataRoot        string
	AllowUnsignedEmbedded bool
	ResolveTrust          func(context.Context, *apppackage.Package) error
	KeyAllowed            func(context.Context, string) bool
	mu                    sync.Mutex
}

func (m *Manager) emit(ctx context.Context, id, event string) {
	_ = m.Repository.Event(ctx, id, event, "")
	m.Bus.Publish(events.Event{Type: event, AppID: id})
}
func (m *Manager) Install(ctx context.Context, p *apppackage.Package, consent bool) (registry.Application, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var empty registry.Application
	if m.ResolveTrust != nil {
		if err := m.ResolveTrust(ctx, p); err != nil {
			return empty, err
		}
	}
	if !consent {
		return empty, errors.New("explicit permission/trust confirmation required")
	}
	if p.Trust != "verified" && (p.Manifest.Runtime.Type == "native" || p.Manifest.Frontend != nil && p.Manifest.Frontend.Type == "web-component") && !m.AllowUnsignedEmbedded {
		return empty, errors.New("unsigned executable/embedded applications are disabled; use an explicit development trust policy")
	}
	id := p.Manifest.Metadata.ID
	apps, err := m.Repository.List(ctx)
	if err != nil {
		return empty, err
	}
	if p.Manifest.Frontend != nil && p.Manifest.Frontend.Type == "web-component" {
		for _, existing := range apps {
			if existing.Manifest.Frontend != nil && existing.Manifest.Frontend.Element == p.Manifest.Frontend.Element {
				return empty, errors.New("custom element is already owned by another application")
			}
		}
	}
	if _, err := m.Repository.Get(ctx, id); err == nil {
		return empty, errors.New("application already installed; use update")
	} else if !errors.Is(err, registry.ErrNotFound) {
		return empty, err
	}
	if err := os.MkdirAll(m.Root, 0750); err != nil {
		return empty, err
	}
	// Other app users may traverse the root, but cannot list it or enter peers'
	// private 0750 directories. They do not belong to a shared writable group.
	if err := os.Chmod(m.Root, 0751); err != nil {
		return empty, err
	}
	if err := os.MkdirAll(m.DataRoot, 0751); err != nil {
		return empty, err
	}
	if err := os.Chmod(m.DataRoot, 0751); err != nil {
		return empty, err
	}
	stage, err := os.MkdirTemp(m.Root, ".install-")
	if err != nil {
		return empty, err
	}
	defer os.RemoveAll(stage)
	if err = p.Extract(stage); err != nil {
		return empty, err
	}
	destination := filepath.Join(m.Root, id)
	if _, err = os.Lstat(destination); !os.IsNotExist(err) {
		return empty, errors.New("installation path already exists")
	}
	if err = os.Mkdir(destination, 0750); err != nil {
		return empty, err
	}
	versionPath := filepath.Join(destination, p.Manifest.Metadata.Version)
	if err = os.Rename(stage, versionPath); err != nil {
		os.Remove(destination)
		return empty, err
	}
	if err = os.Symlink(p.Manifest.Metadata.Version, filepath.Join(destination, "current")); err != nil {
		os.RemoveAll(destination)
		return empty, err
	}
	dataPath := filepath.Join(m.DataRoot, id)
	if err = os.MkdirAll(dataPath, 0750); err != nil {
		os.RemoveAll(destination)
		return empty, err
	}
	now := time.Now().UTC()
	app := registry.Application{Manifest: p.Manifest, Status: "installed", Trust: p.Trust, Digest: p.Digest, InstallPath: versionPath, DataPath: dataPath, InstalledAt: now, UpdatedAt: now, Grants: append([]string{}, p.Manifest.Permissions...)}
	app.PackageBytes = p.SizeBytes
	if p.Signature != nil {
		app.PublisherKey = p.Signature.KeyID
		app.PublisherName = p.Signature.PublisherName
		app.ContentDigest = p.Signature.Digest
	}
	if err = m.Repository.Save(ctx, app); err != nil {
		os.RemoveAll(destination)
		return empty, err
	}
	m.emit(ctx, id, "app.installed")
	if err = m.Runtime.Start(ctx, app); err != nil {
		slog.ErrorContext(ctx, "Application service failed to start", "app_id", id, "error", err)
		app.Status = "failed"
		app.LastError = "Application service failed to start"
		_ = m.Repository.Save(ctx, app)
		m.emit(ctx, id, "app.failed")
		return app, nil
	}
	app.Status = m.Runtime.Status(ctx, app)
	if err = m.Repository.Save(ctx, app); err != nil {
		return app, err
	}
	m.emit(ctx, id, "app.started")
	return app, nil
}
func (m *Manager) Action(ctx context.Context, id, action string) error {
	if !manifest.ValidID(id) {
		return errors.New("invalid app id")
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	app, err := m.Repository.Get(ctx, id)
	if err != nil {
		return err
	}
	return m.actionLocked(ctx, id, action, app, nil)
}

func (m *Manager) actionLocked(ctx context.Context, id, action string, app registry.Application, stopResult *string) error {
	if action != "stop" && m.KeyAllowed != nil && !m.KeyAllowed(ctx, app.PublisherKey) {
		return errors.New("publisher key revoked")
	}
	if action != "stop" && !m.AllowUnsignedEmbedded && (app.Manifest.Runtime.Type == "native" || app.Manifest.Frontend != nil && app.Manifest.Frontend.Type == "web-component") && (app.Trust != "verified" || app.PublisherKey == "") {
		return errors.New("untrusted executable application cannot start under current trust policy")
	}
	var err error
	switch action {
	case "start":
		err = m.Runtime.Start(ctx, app)
	case "stop":
		err = m.Runtime.Stop(ctx, app)
		if stopResult != nil {
			if err != nil {
				*stopResult = "failed"
			} else {
				*stopResult = "succeeded"
			}
		}
	case "restart":
		if err = m.Runtime.Stop(ctx, app); err == nil {
			err = m.Runtime.Start(ctx, app)
		}
	default:
		return errors.New("unknown application action")
	}
	app.UpdatedAt = time.Now().UTC()
	app.Status = m.Runtime.Status(ctx, app)
	app.LastError = ""
	if err != nil {
		app.Status = "failed"
		app.LastError = "Application lifecycle operation failed"
		m.emit(ctx, id, "app.failed")
	} else {
		event := "app.started"
		if action == "stop" {
			event = "app.stopped"
		}
		m.emit(ctx, id, event)
	}
	if saveErr := m.Repository.Save(ctx, app); saveErr != nil {
		return saveErr
	}
	return err
}
func (m *Manager) Uninstall(ctx context.Context, id string, purge bool) error {
	if !manifest.ValidID(id) {
		return errors.New("invalid app id")
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	app, err := m.Repository.Get(ctx, id)
	if err != nil {
		return err
	}
	if err = m.Runtime.Stop(ctx, app); err != nil {
		return err
	}
	if err = m.Runtime.Remove(ctx, app); err != nil {
		return err
	}
	// Resolve targets exclusively from validated ID and configured roots.
	target := filepath.Join(m.Root, id)
	tombstone, err := os.MkdirTemp(m.Root, ".uninstall-")
	if err != nil {
		return err
	}
	os.Remove(tombstone)
	if err = os.Rename(target, tombstone); err != nil {
		return err
	}
	if err = m.Repository.Delete(ctx, id); err != nil {
		os.Rename(tombstone, target)
		return err
	}
	if err = os.RemoveAll(tombstone); err != nil {
		return err
	}
	if purge {
		if err = os.RemoveAll(filepath.Join(m.DataRoot, id)); err != nil {
			return err
		}
	}
	m.emit(ctx, id, "app.uninstalled")
	return nil
}

// Update outcomes describe package and service state, not app data recovery.
var (
	ErrUpdateSnapshotChanged  = errors.New("installed application changed since review")
	ErrUpdateRejected         = errors.New("application update rejected")
	ErrUpdateRolledBack       = errors.New("previous application version restored")
	ErrUpdateRecoveryRequired = errors.New("application update requires administrator recovery")
)

// Update staging and rollback are explicit; existing data is never replaced.
func (m *Manager) Update(ctx context.Context, p *apppackage.Package, consent bool, expectedSnapshot string) (result error) {
	// Errors before the first runtime mutation all have the same public outcome.
	defer func() {
		if result != nil && !errors.Is(result, ErrUpdateRolledBack) && !errors.Is(result, ErrUpdateRecoveryRequired) {
			result = errors.Join(ErrUpdateRejected, result)
		}
	}()
	if !consent {
		return errors.New("update permission confirmation required")
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	old, err := m.Repository.Get(ctx, p.Manifest.Metadata.ID)
	if err != nil {
		return err
	}
	if expectedSnapshot == "" || expectedSnapshot != old.Snapshot() {
		return ErrUpdateSnapshotChanged
	}
	if m.ResolveTrust != nil {
		if err := m.ResolveTrust(ctx, p); err != nil {
			return err
		}
	}
	if old.PublisherKey != "" && (p.Signature == nil || p.Signature.KeyID != old.PublisherKey) {
		return errors.New("publisher change or signature downgrade requires a new installation")
	}
	if old.Trust == "verified" && p.Trust != "verified" {
		return errors.New("verified trust downgrade rejected")
	}
	if p.Trust != "verified" && !m.AllowUnsignedEmbedded {
		return errors.New("unsigned update disabled")
	}
	if old.Manifest.Metadata.Version == p.Manifest.Metadata.Version {
		return errors.New("version already installed")
	}
	if old.Manifest.Runtime.Type != p.Manifest.Runtime.Type || (old.Manifest.Backend == nil) != (p.Manifest.Backend == nil) {
		return errors.New("runtime/backend kind changes require explicit uninstall and reinstall; data is retained")
	}
	if p.Manifest.Frontend != nil && p.Manifest.Frontend.Type == "web-component" {
		apps, err := m.Repository.List(ctx)
		if err != nil {
			return err
		}
		for _, existing := range apps {
			if existing.Manifest.Metadata.ID != p.Manifest.Metadata.ID && existing.Manifest.Frontend != nil && existing.Manifest.Frontend.Element == p.Manifest.Frontend.Element {
				return errors.New("custom element is already owned by another application")
			}
		}
	}
	if old.Manifest.Frontend != nil && p.Manifest.Frontend != nil && p.Manifest.Frontend.Type == "web-component" && old.Manifest.Frontend.Element == p.Manifest.Frontend.Element {
		return errors.New("frontend release requires a new version-qualified Custom Element name")
	}
	stage, err := os.MkdirTemp(m.Root, ".update-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(stage)
	if err = p.Extract(stage); err != nil {
		return err
	}
	root := filepath.Join(m.Root, p.Manifest.Metadata.ID)
	next := filepath.Join(root, p.Manifest.Metadata.Version)
	if _, err = os.Lstat(next); !os.IsNotExist(err) {
		return errors.New("version path already exists")
	}
	current := filepath.Join(root, "current")
	if target, err := os.Readlink(current); err != nil || target != old.Manifest.Metadata.Version {
		return errors.New("installed version pointer does not match registry")
	}
	if err = os.Rename(stage, next); err != nil {
		return err
	}
	app := old
	app.Manifest = p.Manifest
	app.InstallPath = next
	app.Digest = p.Digest
	app.PackageBytes = p.SizeBytes
	app.Trust = p.Trust
	// Revoked existing grants stay revoked. Consent approves only NEW requests.
	app.Grants = []string{}
	for _, permission := range p.Manifest.Permissions {
		requestedBefore := false
		for _, prior := range old.Manifest.Permissions {
			if prior == permission {
				requestedBefore = true
				break
			}
		}
		if old.Has(permission) || !requestedBefore {
			app.Grants = append(app.Grants, permission)
		}
	}
	if p.Signature != nil {
		app.PublisherKey = p.Signature.KeyID
		app.PublisherName = p.Signature.PublisherName
		app.ContentDigest = p.Signature.Digest
	}
	app.LastError = ""
	app.UpdatedAt = time.Now().UTC()
	rollback := func(cause error, startedNew bool) error {
		recovery, cancel := context.WithTimeout(context.WithoutCancel(ctx), 20*time.Second)
		defer cancel()
		recoverPrevious := func() error {
			if startedNew {
				if err := m.Runtime.Stop(recovery, app); err != nil {
					return err
				}
			}
			if startedNew || !updateReady(old, m.Runtime.Status(recovery, old)) {
				if err := m.Runtime.Start(recovery, old); err != nil {
					return err
				}
			}
			old.Status = m.Runtime.Status(recovery, old)
			if !updateReady(old, old.Status) {
				return errors.New("previous application is not healthy")
			}
			if target, err := os.Readlink(current); err != nil || target != old.Manifest.Metadata.Version {
				return errors.New("previous application pointer could not be confirmed")
			}
			if err := m.Repository.Save(recovery, old); err != nil {
				return err
			}
			return os.RemoveAll(next)
		}
		if err := recoverPrevious(); err != nil {
			old.Status = "failed"
			old.LastError = "Application update rollback requires administrator recovery"
			saveErr := m.Repository.Save(recovery, old)
			return errors.Join(ErrUpdateRecoveryRequired, cause, err, saveErr)
		}
		return errors.Join(ErrUpdateRolledBack, cause)
	}
	if err = m.Runtime.Stop(ctx, old); err != nil {
		return rollback(err, false)
	}
	if err = m.Runtime.Start(ctx, app); err != nil {
		return rollback(err, true)
	}
	app.Status = m.Runtime.Status(ctx, app)
	if !updateReady(app, app.Status) {
		return rollback(errors.New("health check failed"), true)
	}
	if err = m.Repository.Save(ctx, app); err != nil {
		return rollback(err, true)
	}
	temporary := filepath.Join(root, ".current-next")
	defer os.Remove(temporary)
	if err = os.Symlink(p.Manifest.Metadata.Version, temporary); err != nil {
		return rollback(err, true)
	}
	if err = os.Rename(temporary, current); err != nil {
		return rollback(err, true)
	}
	m.emit(ctx, app.Manifest.Metadata.ID, "app.updated")
	return nil
}

func updateReady(app registry.Application, status string) bool {
	if app.Manifest.Backend != nil || app.Manifest.Runtime.Type == "container" {
		return status == "running"
	}
	return status == "ready" || status == "running"
}
