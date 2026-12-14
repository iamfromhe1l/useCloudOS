package groupcandidate_test

import (
	"os"
	"path/filepath"
	"slices"
	"testing"

	"usecloudos/backend/internal/manifest"
	g "usecloudos/backend/internal/manifest/groupcandidate"
	"usecloudos/backend/internal/registry"
)

func releaseData(t *testing.T) (g.GroupCandidate, g.DataOwners, g.DataRoots, []registry.Application) {
	t.Helper()
	raw, err := os.ReadFile("../../apppackage/testdata/immich-v3.4.2/candidate.yaml")
	if err != nil {
		t.Fatal(err)
	}
	c, err := g.ParseGroupCandidate(raw)
	if err != nil {
		t.Fatal(err)
	}
	owners := g.DataOwners{Media: "immich-server", Postgres: "database", ModelCache: "immich-machine-learning"}
	root := t.TempDir()
	roots := g.DataRoots{AppData: filepath.Join(root, "apps"), Shared: filepath.Join(root, "shared"), Family: filepath.Join(root, "family"), Local: true}
	// Hypothetical rows passed by value only. No registry writes or grant API.
	app := registry.Application{DataPath: filepath.Join(roots.AppData, c.Metadata.ID), Grants: []string{"storage.app-data"}}
	app.Manifest.Metadata = c.Metadata
	app.Manifest.Permissions = slices.Clone(c.Permissions)
	app.Manifest.Runtime.Type = c.Runtime.Type
	peer := registry.Application{DataPath: filepath.Join(roots.AppData, "immich-other")}
	peer.Manifest.Metadata.ID = "immich-other"
	return c, owners, roots, []registry.Application{app, peer}
}

func TestDataOwnersMatchPersistentServices(t *testing.T) {
	c, owners, _, _ := releaseData(t)
	plan, err := c.PlanData(owners)
	if err != nil {
		t.Fatal(err)
	}
	for service, want := range map[string]string{"immich-server": "/data", "database": "/var/lib/postgresql/data", "immich-machine-learning": "/cache", "redis": "", "../family": "", "": ""} {
		if got, ok := plan.Target(service); got != want || ok != (want != "") {
			t.Fatalf("%s got %s %v", service, got, ok)
		}
	}
	for _, bad := range []g.DataOwners{
		{}, {Media: "immich-server", Postgres: "database", ModelCache: "database"},
		{Media: "database", Postgres: "immich-server", ModelCache: "immich-machine-learning"},
		{Media: "immich-server", Postgres: "redis", ModelCache: "immich-machine-learning"},
		{Media: "immich-server", Postgres: "../files", ModelCache: "immich-machine-learning"},
	} {
		if _, err := c.PlanData(bad); err == nil {
			t.Fatalf("accepted %+v", bad)
		}
	}
	for _, rights := range [][]string{nil, {"storage.app-data", manifest.FamilyPermission}, {"storage.app-data", "storage.shared.read"}} {
		changed := c
		changed.Permissions = rights
		if _, err := changed.PlanData(owners); err == nil {
			t.Fatalf("accepted %v", rights)
		}
	}
	for i := range c.Runtime.Group.Services {
		svc := &c.Runtime.Group.Services[i]
		svc.PersistentData = !svc.PersistentData
		if _, err := c.PlanData(owners); err == nil {
			t.Fatalf("changed persistence of %s", svc.ID)
		}
		svc.PersistentData = !svc.PersistentData
	}
}

func TestDataPlacementRejectsAmbiguousOwnership(t *testing.T) {
	c, owners, roots, apps := releaseData(t)
	plan, err := c.PlanData(owners)
	if err != nil {
		t.Fatal(err)
	}
	check := func(t *testing.T, r g.DataRoots, rows []registry.Application) {
		t.Helper()
		if identity, err := plan.CheckPlacement(r, rows); err == nil || identity != (g.DataIdentity{}) {
			t.Fatal("invalid placement produced identity")
		}
	}
	disabled := roots
	disabled.Family = ""
	check(t, disabled, apps)
	disabled.FamilyVerifiedDisabled = true
	if _, err := plan.CheckPlacement(disabled, apps); err != nil {
		t.Fatal(err)
	}
	disabled.Family = roots.Family
	check(t, disabled, apps)
	check(t, roots, nil)
	check(t, roots, apps[1:])
	check(t, roots, append(slices.Clone(apps), apps[0]))
	for name, change := range map[string]func(*g.DataRoots, []registry.Application){
		"unknown backing":          func(r *g.DataRoots, _ []registry.Application) { r.Local = false },
		"missing shared inventory": func(r *g.DataRoots, _ []registry.Application) { r.Shared = "" },
		"family ancestor":          func(r *g.DataRoots, _ []registry.Application) { r.Family = filepath.Dir(r.AppData) },
		"family inside database":   func(r *g.DataRoots, a []registry.Application) { r.Family = filepath.Join(a[0].DataPath, "database") },
		"shared tree":              func(r *g.DataRoots, _ []registry.Application) { r.Shared = r.AppData },
		"peer owns cache": func(_ *g.DataRoots, a []registry.Application) {
			a[1].DataPath = filepath.Join(a[0].DataPath, "immich-machine-learning")
		},
		"peer parent":         func(r *g.DataRoots, a []registry.Application) { a[1].DataPath = r.AppData },
		"foreign root":        func(_ *g.DataRoots, a []registry.Application) { a[0].DataPath = a[1].DataPath },
		"noncanonical":        func(_ *g.DataRoots, a []registry.Application) { a[0].DataPath += "/../immich" },
		"relative":            func(r *g.DataRoots, a []registry.Application) { r.AppData = "apps"; a[0].DataPath = "apps/immich" },
		"missing declaration": func(_ *g.DataRoots, a []registry.Application) { a[0].Manifest.Permissions = nil },
		"revoked":             func(_ *g.DataRoots, a []registry.Application) { a[0].Grants = nil },
		"extra grant": func(_ *g.DataRoots, a []registry.Application) {
			a[0].Grants = []string{"storage.app-data", manifest.FamilyPermission}
		},
		"different revision": func(_ *g.DataRoots, a []registry.Application) { a[0].Manifest.Metadata.Version = "0.0.1" },
		"ordinary OCI":       func(_ *g.DataRoots, a []registry.Application) { a[0].Manifest.Runtime.Type = "container" },
	} {
		t.Run(name, func(t *testing.T) {
			r, a := roots, slices.Clone(apps)
			change(&r, a)
			check(t, r, a)
		})
	}
}

func TestRetainDataAcrossLifecycleAndUpdateReview(t *testing.T) {
	c, owners, roots, apps := releaseData(t)
	identity := func(candidate g.GroupCandidate, mapping g.DataOwners, r g.DataRoots, rows []registry.Application) g.DataIdentity {
		t.Helper()
		p, err := candidate.PlanData(mapping)
		if err != nil {
			t.Fatal(err)
		}
		id, err := p.CheckPlacement(r, rows)
		if err != nil {
			t.Fatal(err)
		}
		return id
	}
	before := identity(c, owners, roots, apps)
	order, err := c.Plan()
	if err != nil {
		t.Fatal(err)
	}
	states := map[string]g.ServiceObservation{}
	for _, id := range order.Start {
		states[id] = g.ServiceObservation{Execution: g.ExecutionRunning, Health: g.HealthReady}
	}
	states[owners.Media] = g.ServiceObservation{Execution: g.ExecutionRunning, Health: g.HealthUnhealthy}
	if order.Next(g.StartGroup, states).Action != "blocked" || order.Observe(states).State != "degraded" {
		t.Fatal("partial failure not observed")
	}
	apps[0].Status = "failed"
	for _, id := range order.Stop {
		if step := order.Next(g.StopGroup, states); step.Action != "stop" || step.Service != id {
			t.Fatalf("stop: %+v", step)
		}
		if err := before.CheckContinuity(identity(c, owners, roots, apps)); err != nil {
			t.Fatal(err)
		}
		states[id] = g.ServiceObservation{Execution: g.ExecutionStopped}
	}
	if order.Next(g.StopGroup, states).Action != "done" {
		t.Fatal("incomplete stop")
	}
	apps[0].Status = "stopped"
	if err := before.CheckContinuity(identity(c, owners, roots, apps)); err != nil {
		t.Fatal(err)
	}
	// A hypothetical version change tests identity only, not a second release.
	c.Metadata.Version = "3.4.2+review"
	apps[0].Manifest.Metadata = c.Metadata
	slices.Reverse(c.Runtime.Group.Services)
	if err := before.CheckContinuity(identity(c, owners, roots, apps)); err != nil {
		t.Fatal(err)
	}
	swapped := owners
	swapped.ModelCache, swapped.Postgres = owners.Postgres, owners.ModelCache
	if before.CheckContinuity(identity(c, swapped, roots, apps)) == nil {
		t.Fatal("role exchange allowed")
	}
	roots.AppData = filepath.Join(t.TempDir(), "other")
	for i := range apps {
		apps[i].DataPath = filepath.Join(roots.AppData, apps[i].Manifest.Metadata.ID)
	}
	if before.CheckContinuity(identity(c, owners, roots, apps)) == nil {
		t.Fatal("relocation allowed")
	}
	if before.CheckContinuity(g.DataIdentity{}) == nil {
		t.Fatal("missing placement accepted")
	}
}
