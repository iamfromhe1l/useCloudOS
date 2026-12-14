package appmanager

import (
	"os"
	"path/filepath"
	"testing"

	"usecloudos/backend/internal/events"
	g "usecloudos/backend/internal/manifest/groupcandidate"
	"usecloudos/backend/internal/registry"
	"usecloudos/backend/internal/registrytest"
)

// Exercise the manager's state writes, not a group installation. The sole
// in-memory row is seeded after analysis. No Runtime owns a real mount.
func TestGroupDataSurvivesManagerActions(t *testing.T) {
	raw, err := os.ReadFile("../apppackage/testdata/immich-v3.4.2/candidate.yaml")
	if err != nil {
		t.Fatal(err)
	}
	c, err := g.ParseGroupCandidate(raw)
	if err != nil {
		t.Fatal(err)
	}
	data, err := c.PlanData(g.DataOwners{Media: "immich-server", Postgres: "database", ModelCache: "immich-machine-learning"})
	if err != nil {
		t.Fatal(err)
	}
	repo := registrytest.New()
	runtime := &fakeRuntime{fail: true}
	root := t.TempDir()
	m := Manager{Repository: repo, Runtime: runtime, Bus: events.New(), DataRoot: filepath.Join(root, "apps")}
	roots := g.DataRoots{AppData: m.DataRoot, Shared: filepath.Join(root, "shared"), Family: filepath.Join(root, "family"), Local: true}
	app := registry.Application{Status: "stopped", DataPath: filepath.Join(m.DataRoot, c.Metadata.ID), Grants: []string{"storage.app-data"}}
	app.Manifest.Metadata = c.Metadata
	app.Manifest.Runtime.Type = c.Runtime.Type
	app.Manifest.Permissions = c.Permissions
	ctx := t.Context()
	if err := repo.Save(ctx, app); err != nil {
		t.Fatal(err)
	}
	sentinels := map[string]string{}
	for _, svc := range c.Runtime.Group.Services {
		if _, owned := data.Target(svc.ID); !owned {
			continue
		}
		dir := filepath.Join(app.DataPath, svc.ID)
		if err := os.MkdirAll(dir, 0700); err != nil {
			t.Fatal(err)
		}
		path := filepath.Join(dir, "sentinel")
		if err := os.WriteFile(path, []byte(svc.ID), 0600); err != nil {
			t.Fatal(err)
		}
		sentinels[path] = svc.ID
	}
	identity := func(status string) g.DataIdentity {
		t.Helper()
		rows, err := repo.List(ctx)
		if err != nil || len(rows) != 1 || rows[0].Status != status {
			t.Fatalf("expected %s: %+v %v", status, rows, err)
		}
		identity, err := data.CheckPlacement(roots, rows)
		if err != nil {
			t.Fatal(err)
		}
		return identity
	}
	before := identity("stopped")
	for _, step := range []struct{ action, status string }{
		{"start", "failed"}, {"stop", "stopped"}, {"start", "running"}, {"stop", "stopped"},
	} {
		err := m.Action(ctx, c.Metadata.ID, step.action)
		if (err != nil) != (step.status == "failed") {
			t.Fatalf("%s: %v", step.action, err)
		}
		if err := before.CheckContinuity(identity(step.status)); err != nil {
			t.Fatal(err)
		}
		for path, want := range sentinels {
			got, err := os.ReadFile(path)
			if err != nil || string(got) != want {
				t.Fatalf("%s changed %s data: %v", step.action, want, err)
			}
		}
		runtime.fail = false
	}
	if len(runtime.started) != 1 || runtime.stops != 2 {
		t.Fatal("unexpected automatic lifecycle action")
	}
}
