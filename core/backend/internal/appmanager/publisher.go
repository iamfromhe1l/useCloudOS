package appmanager

import (
	"context"
	"usecloudos/backend/internal/manifest"
	"usecloudos/backend/internal/registry"
)

// ReviewPublisher serializes the final registry read and trust update with
// installation and lifecycle changes. The callback must not reenter Manager.
func (m *Manager) ReviewPublisher(ctx context.Context, key string, review func([]registry.Application) error) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	apps, err := m.Repository.List(ctx)
	if err != nil {
		return err
	}
	var matching []registry.Application
	for _, a := range apps {
		if a.PublisherKey == key {
			matching = append(matching, a)
		}
	}
	return review(matching)
}

// StopReviewed checks the installation again inside the same critical section
// as Stop. A successful command does not prove the process remains stopped.
func (m *Manager) StopReviewed(ctx context.Context, expected registry.Application) string {
	m.mu.Lock()
	defer m.mu.Unlock()
	id := expected.Manifest.Metadata.ID
	if expected.PublisherKey == "" || !manifest.ValidID(id) {
		return "skipped"
	}
	app, err := m.Repository.Get(ctx, id)
	if err != nil || ctx.Err() != nil {
		return "unknown"
	}
	if app.Manifest.Metadata.ID != id || app.PublisherKey != expected.PublisherKey ||
		app.Digest != expected.Digest || app.Manifest.Metadata.Version != expected.Manifest.Metadata.Version ||
		!app.InstalledAt.Equal(expected.InstalledAt) || app.InstallPath != expected.InstallPath || app.ContentDigest != expected.ContentDigest {
		return "skipped"
	}
	result := "unknown"
	_ = m.actionLocked(ctx, id, "stop", app, &result)
	return result
}
