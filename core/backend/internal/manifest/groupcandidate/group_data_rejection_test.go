package groupcandidate_test

import (
	"slices"
	"testing"

	g "usecloudos/backend/internal/manifest/groupcandidate"
)

func TestManagedDataDeclarations(t *testing.T) {
	for name, change := range map[string]func(*storageFixture){
		"unknown generation":       func(f *storageFixture) { f.instance.Generation = [16]byte{} },
		"unsupported rights":       func(f *storageFixture) { f.candidate.Permissions = append(f.candidate.Permissions, "network.lan") },
		"empty":                    func(f *storageFixture) { f.requirements = nil; f.areas = nil },
		"too many":                 func(f *storageFixture) { f.requirements = slices.Repeat(f.requirements, 7) },
		"missing persistent owner": func(f *storageFixture) { f.requirements = f.requirements[:4]; f.areas = f.areas[:4] },
		"stateless":                func(f *storageFixture) { f.candidate.Runtime.Group.Services[0].PersistentData = false },
		"stranger":                 func(f *storageFixture) { f.requirements[0].Service = "other"; f.areas[0].Service = "other" },
		"overlap":                  func(f *storageFixture) { f.requirements[3].Target = "/data/media" },
		"duplicate role":           func(f *storageFixture) { f.requirements[0] = f.requirements[1]; f.requirements[0].Target = "/app/data" },
		"duplicate target":         func(f *storageFixture) { f.requirements[0] = f.requirements[1] },
		"media write":              func(f *storageFixture) { f.requirements[3].Access = g.ReadWrite },
		"unknown mode":             func(f *storageFixture) { f.requirements[0].Access = "" },
		"wrong role":               func(f *storageFixture) { f.requirements[0].Role = g.Cache },
		"extra area":               func(f *storageFixture) { f.areas = append(f.areas, f.areas[0]) },
		"missing area":             func(f *storageFixture) { f.areas = f.areas[1:] },
		"owner alias":              func(f *storageFixture) { f.areas[0].Role = f.areas[1].Role },
		"zero source":              func(f *storageFixture) { f.areas[0].Source = g.AreaID{} },
		"source alias":             func(f *storageFixture) { f.areas[0].Source = f.areas[4].Source },
		"foreign owner":            func(f *storageFixture) { f.areas[0].App = "app-b" },
		"old installation":         func(f *storageFixture) { f.areas[0].Generation[1]++ },
	} {
		t.Run(name, func(t *testing.T) {
			f := serviceStorage(t, "app-a", 1)
			change(&f)
			if p, err := f.candidate.PlanServiceData(f.instance, f.requirements, f.areas); err == nil || p != (g.DataPlan{}) {
				t.Fatal("invalid mapping accepted")
			}
		})
	}
	f := serviceStorage(t, "app-a", 1)
	for _, bad := range []string{"", "/", "data", "/DATA", "/data/", "//data", "/data/../data", "/data/./", "/data\x00", "/data\\", "/etc", "/var/run/docker.sock", "/proc", "/family", "/shared", "/fixture/apps/app-b"} {
		f.requirements[1].Target = bad
		if _, err := f.candidate.PlanServiceData(f.instance, f.requirements, f.areas); err == nil {
			t.Fatalf("accepted %q", bad)
		}
	}
}

func TestManagedDataEvidence(t *testing.T) {
	f := serviceStorage(t, "app-a", 1)
	peer := serviceStorage(t, "app-b", 2)
	p, id := f.plan(t)
	web := g.Member{Instance: f.instance, Service: "web"}
	check := func(snapshot map[g.Member]g.DataObservation) error {
		return p.CheckServiceData(g.StartGroup, f.roots, f.rows, id, snapshot)
	}
	live := func() map[g.Member]g.DataObservation {
		snapshot := f.snapshot()
		for m, o := range snapshot {
			o.State = g.ServiceObservation{Execution: g.ExecutionRunning, Health: g.HealthReady}
			o.Attached = p.Volumes(m)
			slices.Reverse(o.Attached)
			snapshot[m] = o
		}
		return snapshot
	}
	if err := check(live()); err != nil {
		t.Fatal(err)
	}
	for name, change := range map[string]func(*g.DataObservation){
		"unknown isolation":  func(o *g.DataObservation) { o.IsolationVerified = false },
		"unknown execution":  func(o *g.DataObservation) { o.State = g.ServiceObservation{} },
		"absent with mounts": func(o *g.DataObservation) { o.State = g.ServiceObservation{Execution: g.ExecutionAbsent} },
		"missing revision":   func(o *g.DataObservation) { o.Revision = "" },
		"missing retained":   func(o *g.DataObservation) { o.Retained = nil },
		"duplicate retained": func(o *g.DataObservation) { o.Retained[1] = o.Retained[0] },
		"unknown mounts":     func(o *g.DataObservation) { o.Attached = nil },
		"partial":            func(o *g.DataObservation) { o.Attached = o.Attached[1:] },
		"extra":              func(o *g.DataObservation) { o.Attached = append(o.Attached, g.DataVolume{}) },
		"duplicate":          func(o *g.DataObservation) { o.Attached[0] = o.Attached[1] },
		"wrong target":       func(o *g.DataObservation) { o.Attached[0].Target = "/data/../data" },
		"changed mode": func(o *g.DataObservation) {
			for j, v := range o.Attached {
				if v.Role == g.Media {
					o.Attached[j].Access = g.ReadWrite
				}
			}
		},
		"dependency mount": func(o *g.DataObservation) { o.Attached[0].Source = f.areas[4].Source },
		"peer mount":       func(o *g.DataObservation) { o.Attached[0].Source = peer.areas[0].Source },
	} {
		t.Run(name, func(t *testing.T) {
			snapshot := live()
			o := snapshot[web]
			change(&o)
			snapshot[web] = o
			if check(snapshot) == nil {
				t.Fatal("accepted contradictory evidence")
			}
		})
	}
	snapshot := live()
	delete(snapshot, web)
	if check(snapshot) == nil {
		t.Fatal("missing member")
	}
	snapshot[g.Member{Instance: peer.instance, Service: "web"}] = live()[web]
	if check(snapshot) == nil {
		t.Fatal("same digest, different app")
	}
	snapshot[web] = live()[web]
	if check(snapshot) == nil {
		t.Fatal("extra member")
	}
	f.rows[0].Digest = peer.instance.Digest[:63] + "b"
	if check(live()) == nil {
		t.Fatal("mismatched package")
	}
}

func TestManagedDataCannotSharePeerHandles(t *testing.T) {
	a, b := serviceStorage(t, "app-a", 1), serviceStorage(t, "app-b", 2)
	_, left := a.plan(t)
	b.areas[3].Source = a.areas[3].Source // Even a read-only area is exclusive.
	_, right := b.plan(t)
	for _, peer := range []g.DataIdentity{{}, left, right} {
		if left.CheckDisjoint(peer) == nil {
			t.Fatal("missing or overlapping assignment accepted")
		}
	}
}

func TestManagedDataStatelessAndLegacyBoundary(t *testing.T) {
	f := serviceStorage(t, "app-a", 1)
	f.candidate.Runtime.Group.Services[1].PersistentData = false
	f.requirements, f.areas = f.requirements[:4], f.areas[:4]
	p, retained := f.plan(t)
	db := g.Member{Instance: f.instance, Service: "database"}
	if v := p.Volumes(db); v == nil || len(v) != 0 {
		t.Fatal("stateless service not explicit")
	}
	snapshot := f.snapshot()
	o := snapshot[g.Member{Instance: f.instance, Service: "web"}]
	o.Retained = []g.AreaID{}
	snapshot[db] = o
	if err := p.CheckServiceData(g.StartGroup, f.roots, f.rows, retained, snapshot); err != nil {
		t.Fatal(err)
	}
	o.Attached = nil
	snapshot[db] = o
	if p.CheckServiceData(g.StartGroup, f.roots, f.rows, retained, snapshot) == nil {
		t.Fatal("unknown treated as empty")
	}
	c, owners, roots, rows := releaseData(t)
	legacy, err := c.PlanData(owners)
	if err != nil {
		t.Fatal(err)
	}
	old, err := legacy.CheckPlacement(roots, rows)
	if err != nil {
		t.Fatal(err)
	}
	if old.CheckDisjoint(retained) == nil || legacy.CheckServiceData(g.StartGroup, roots, rows, old, snapshot) == nil {
		t.Fatal("legacy ownership used for managed review")
	}
}
