package groupcandidate_test

import (
	"slices"
	"strings"
	"testing"
	"time"

	g "usecloudos/backend/internal/manifest/groupcandidate"
	"usecloudos/backend/internal/registry"
)

type storageFixture struct {
	candidate    g.GroupCandidate
	instance     g.Instance
	requirements []g.DataRequirement
	areas        []g.ServiceArea
	roots        g.DataRoots
	rows         []registry.Application
}

func serviceStorage(t *testing.T, app string, seed byte) storageFixture {
	t.Helper()
	c, err := g.ParseGroupCandidate(candidateFixture(t))
	if err != nil {
		t.Fatal(err)
	}
	c.Metadata.ID = app
	i := g.Instance{App: app, Version: c.Metadata.Version, Digest: strings.Repeat("a", 64), Generation: [16]byte{seed}}
	req := []g.DataRequirement{
		{"web", g.Config, "/config", g.ReadWrite},
		{"web", g.Data, "/data", g.ReadWrite},
		{"web", g.Cache, "/cache", g.ReadWrite},
		{"web", g.Media, "/media", g.ReadOnly},
		{"database", g.Data, "/data", g.ReadWrite},
	}
	var areas []g.ServiceArea
	for j, r := range req {
		areas = append(areas, g.ServiceArea{App: app, Generation: i.Generation, Service: r.Service, Role: r.Role, Source: g.AreaID{seed, byte(j + 1)}})
	}
	roots := g.DataRoots{AppData: "/fixture/apps", Shared: "/fixture/shared", Family: "/fixture/family", Local: true}
	row := registry.Application{UpdatedAt: time.Unix(100, 0), DataPath: roots.AppData + "/" + app, Digest: i.Digest, Grants: []string{"storage.app-data"}}
	row.Manifest.Metadata = c.Metadata
	row.Manifest.Permissions = slices.Clone(c.Permissions)
	row.Manifest.Runtime.Type = c.Runtime.Type
	return storageFixture{c, i, req, areas, roots, []registry.Application{row}}
}

func (f storageFixture) plan(t *testing.T) (g.DataPlan, g.DataIdentity) {
	t.Helper()
	p, err := f.candidate.PlanServiceData(f.instance, f.requirements, f.areas)
	if err != nil {
		t.Fatal(err)
	}
	retained, err := p.CheckPlacement(f.roots, f.rows)
	if err != nil {
		t.Fatal(err)
	}
	return p, retained
}

func (f storageFixture) snapshot() map[g.Member]g.DataObservation {
	// Construct independent observations, not a projection of plan.Volumes.
	out := map[g.Member]g.DataObservation{}
	for _, a := range f.areas {
		m := g.Member{Instance: f.instance, Service: a.Service}
		o := out[m]
		o.Revision = f.rows[0].Snapshot()
		o.State = g.ServiceObservation{Execution: g.ExecutionAbsent}
		o.IsolationVerified = true
		o.Retained = append(o.Retained, a.Source)
		o.Attached = []g.DataVolume{}
		out[m] = o
	}
	return out
}

func TestManagedDataLifecycle(t *testing.T) {
	f, b := serviceStorage(t, "app-a", 1), serviceStorage(t, "app-b", 2)
	f.rows = append(f.rows, b.rows[0])
	plan, identity := f.plan(t)
	peer, other := b.plan(t)
	if err := identity.CheckDisjoint(other); err != nil {
		t.Fatal(err)
	}
	if _, ok := plan.Target("web"); ok || plan.Volumes(g.Member{Instance: b.instance, Service: "web"}) != nil {
		t.Fatal("lossy or foreign view")
	}
	contents := map[g.AreaID]string{}
	for _, a := range append(slices.Clone(f.areas), b.areas...) {
		contents[a.Source] = a.App + "/" + a.Service + "/" + string(a.Role)
	}
	snapshot := f.snapshot()
	drive := func(intent g.Intent) {
		t.Helper()
		attempt, err := f.candidate.Begin(intent)
		if err != nil {
			t.Fatal(err)
		}
		for range 10 {
			if err := plan.CheckServiceData(intent, f.roots, f.rows, identity, snapshot); err != nil {
				t.Fatal(err)
			}
			states := map[string]g.ServiceObservation{}
			for m, o := range snapshot {
				states[m.Service] = o.State
			}
			step := attempt.Advance(states)
			m := g.Member{Instance: f.instance, Service: step.Service}
			o := snapshot[m]
			switch step.Action {
			case "create":
				o.Attached = plan.Volumes(m)
				o.State = g.ServiceObservation{Execution: g.ExecutionStopped}
			case "start":
				for _, v := range o.Attached {
					if contents[v.Source] != "app-a/"+m.Service+"/"+string(v.Role) {
						t.Fatal("wrong backing or sentinel lost")
					}
					if (v.Access == g.ReadOnly) != (v.Role == g.Media) {
						t.Fatal("incorrect access")
					}
				}
				o.State = g.ServiceObservation{Execution: g.ExecutionRunning, Health: g.HealthReady}
			case "stop":
				o.State = g.ServiceObservation{Execution: g.ExecutionStopped}
			case "remove":
				o.State = g.ServiceObservation{Execution: g.ExecutionAbsent}
				o.Attached = []g.DataVolume{}
			case "done":
				return
			default:
				t.Fatalf("unexpected step %+v", step)
			}
			snapshot[m] = o
		}
		t.Fatal("did not converge")
	}
	drive(g.StartGroup)
	web := g.Member{Instance: f.instance, Service: "web"}
	o := snapshot[web]
	o.State.Health = g.HealthUnhealthy
	snapshot[web] = o
	drive(g.StopGroup)
	drive(g.StartGroup)
	changeGrant := func(grants []string) {
		f.rows[0].UpdatedAt = f.rows[0].UpdatedAt.Add(time.Second)
		f.rows[0].Grants = grants
		if plan.CheckServiceData(g.StopGroup, f.roots, f.rows, identity, snapshot) == nil {
			t.Fatal("accepted stale observation")
		}
		for m, o := range snapshot {
			o.Revision = f.rows[0].Snapshot()
			snapshot[m] = o
		}
	}
	changeGrant(nil)
	if plan.CheckServiceData(g.StartGroup, f.roots, f.rows, identity, snapshot) == nil {
		t.Fatal("revoked restart")
	}
	drive(g.StopGroup)
	drive(g.RemoveGroup)
	changeGrant([]string{"storage.app-data"})
	drive(g.StartGroup)
	for _, v := range peer.Volumes(g.Member{Instance: b.instance, Service: "web"}) {
		if !strings.HasPrefix(contents[v.Source], "app-b/") {
			t.Fatal("peer data changed")
		}
	}
}

func TestManagedDataContinuity(t *testing.T) {
	f := serviceStorage(t, "app-a", 1)
	p, before := f.plan(t)
	web := g.Member{Instance: f.instance, Service: "web"}
	previous := p.Volumes(web)
	if len(previous) != 4 {
		t.Fatal("missing volumes")
	}
	previous[0].Access = ""
	if p.Volumes(web)[0].Access == "" {
		t.Fatal("mutable view")
	}
	f.candidate.Metadata.Version = "0.2.0"
	f.instance.Version = "0.2.0"
	f.instance.Digest = strings.Repeat("b", 64)
	f.rows[0].Manifest.Metadata = f.candidate.Metadata
	f.rows[0].Digest = f.instance.Digest
	slices.Reverse(f.requirements)
	slices.Reverse(f.areas)
	next, after := f.plan(t)
	if before.CheckContinuity(after) != nil || next.Volumes(web) != nil || !slices.Equal(next.Volumes(g.Member{Instance: f.instance, Service: "web"}), p.Volumes(web)) {
		t.Fatal("unstable ownership or stale member")
	}
	for name, change := range map[string]func(*storageFixture){
		"move":         func(x *storageFixture) { x.requirements[0].Target = "/app/data" },
		"swap backing": func(x *storageFixture) { x.areas[0].Source, x.areas[1].Source = x.areas[1].Source, x.areas[0].Source },
		"reinstall": func(x *storageFixture) {
			x.instance.Generation[1]++
			for j := range x.areas {
				x.areas[j].Generation = x.instance.Generation
			}
		},
	} {
		t.Run(name, func(t *testing.T) {
			x := f
			x.requirements = slices.Clone(f.requirements)
			x.areas = slices.Clone(f.areas)
			change(&x)
			_, changed := x.plan(t)
			if before.CheckContinuity(changed) == nil {
				t.Fatal("changed ownership accepted")
			}
		})
	}
}

func TestDataPlanMatchesInstance(t *testing.T) {
	f := serviceStorage(t, "app-a", 1)
	managed, _ := f.plan(t)
	c, owners, _, _ := releaseData(t)
	legacy, err := c.PlanData(owners)
	if err != nil {
		t.Fatal(err)
	}
	generation, digest := f.instance, f.instance
	generation.Generation[1]++
	digest.Digest = strings.Repeat("b", 64)
	for name, other := range map[string]g.Instance{"exact": f.instance, "generation": generation, "digest": digest} {
		t.Run(name, func(t *testing.T) {
			if managed.MatchesInstance(other) != (name == "exact") {
				t.Error("managed plan must match only its bound instance")
			}
			other.App, other.Version = c.Metadata.ID, c.Metadata.Version
			if !legacy.MatchesInstance(other) {
				t.Error("unbound plan rejected a valid instance")
			}
			other.Generation = [16]byte{}
			if legacy.MatchesInstance(other) {
				t.Error("unbound plan accepted a missing generation")
			}
		})
	}
}
