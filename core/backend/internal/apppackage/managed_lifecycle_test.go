package apppackage_test

import (
	"context"
	"testing"
	"time"

	"usecloudos/backend/internal/appmanager"
	r "usecloudos/backend/internal/appmanager/groupreview"
	"usecloudos/backend/internal/apppackage"
	g "usecloudos/backend/internal/manifest/groupcandidate"
	"usecloudos/backend/internal/registry"
	"usecloudos/backend/internal/registrytest"
)

type pair struct {
	*r.Lifecycle
	manager *appmanager.Manager
	release apppackage.GroupEvidence
	spec    r.ManagedSpec
	row     registry.Application
	sample  r.NetworkObservation
	input   r.Inspection
	db, web g.Member
	clock   func() time.Time
	session r.SecretSession
}

func managedPair(t *testing.T) *pair {
	t.Helper()
	f := &pair{release: apppackage.ManagedPairEvidence(t)}
	raw, digest, sig := f.release.Declaration()
	c, err := g.ParseGroupCandidate(raw)
	if err != nil {
		t.Fatal(err)
	}
	i := g.Instance{App: c.Metadata.ID, Version: c.Metadata.Version, Digest: digest, Generation: [16]byte{1}}
	f.db = g.Member{Instance: i, Service: "database"}
	f.web = g.Member{Instance: i, Service: "web"}
	roots := g.DataRoots{AppData: "/fixture/apps", Shared: "/fixture/shared", Local: true, FamilyVerifiedDisabled: true}
	now := time.Unix(100, 0)
	f.clock = func() time.Time { return now }
	f.row = registry.Application{Digest: digest, DataPath: roots.AppData + "/" + i.App, Grants: c.Permissions, Trust: "verified", PublisherKey: sig.KeyID, PublisherName: sig.PublisherName, ContentDigest: sig.Digest, Status: "stopped"}
	f.row.UpdatedAt = now.Add(-time.Second)
	f.row.Manifest.Metadata = c.Metadata
	f.row.Manifest.Runtime.Type = c.Runtime.Type
	f.row.Manifest.Permissions = c.Permissions
	f.manager = &appmanager.Manager{Repository: registrytest.New(), DataRoot: roots.AppData, KeyAllowed: func(context.Context, string) bool { return true }, ResolveTrust: func(_ context.Context, p *apppackage.Package) error { p.Trust = "verified"; return nil }}
	if err = f.manager.Repository.Save(t.Context(), f.row); err != nil {
		t.Fatal(err)
	}
	f.spec = r.ManagedSpec{Revision: f.row.Snapshot(), Recipients: map[string]r.SecretPurpose{"database": r.DatabaseLogin}, Requirements: []g.DataRequirement{
		{Service: "database", Role: g.Data, Target: "/data", Access: g.ReadWrite},
		{Service: "web", Role: g.Config, Target: "/config", Access: g.ReadWrite},
		{Service: "web", Role: g.Cache, Target: "/cache", Access: g.ReadWrite},
		{Service: "web", Role: g.Media, Target: "/media", Access: g.ReadOnly},
	}}
	for j, q := range f.spec.Requirements {
		f.spec.Areas = append(f.spec.Areas, g.ServiceArea{App: i.App, Generation: i.Generation, Service: q.Service, Role: q.Role, Source: g.AreaID{byte(j + 1)}})
	}
	plan, err := c.PlanServiceData(i, f.spec.Requirements, f.spec.Areas)
	if err != nil {
		t.Fatal(err)
	}
	f.spec.Retained, err = plan.CheckPlacement(roots, []registry.Application{f.row})
	if err != nil {
		t.Fatal(err)
	}
	f.Lifecycle, err = r.BeginManaged(f.manager, f.release, i, f.spec, f.clock)
	if err != nil {
		t.Fatal(err)
	}
	f.sample = r.NetworkObservation{Network: f.ManagedID(), Isolated: true}
	f.sample.Captured = now
	f.sample.Expires = now.Add(time.Second)
	f.sample.Inspection = r.Inspection{Current: i, Roots: roots, Members: map[g.Member]r.MemberState{}, ServiceData: map[g.Member]g.DataObservation{}}
	for _, service := range c.Runtime.Group.Services {
		m := g.Member{Instance: i, Service: service.ID}
		s := r.MemberState{ContainerID: "fixture-" + m.Service, Image: service.Image, NetworkMode: "none", RestartPolicy: "no"}
		s.Execution = g.ExecutionStopped
		f.sample.Inspection.Members[m] = s
		d := g.DataObservation{Revision: f.spec.Revision, State: s.ServiceObservation, IsolationVerified: true, Attached: plan.Volumes(m)}
		for _, v := range d.Attached {
			d.Retained = append(d.Retained, v.Source)
		}
		f.sample.Inspection.ServiceData[m] = d
	}
	f.input = r.Inspection{Sample: func(context.Context) (r.NetworkObservation, error) { return f.sample, nil }}
	ref, ver, ok := f.NewSecret(r.DatabaseLogin, f.spec.Revision, "database")
	if !ok {
		t.Fatal("reference")
	}
	f.session, ok = ref.Start(ver, i)
	if !ok {
		t.Fatal("session")
	}
	return f
}

func (f *pair) state(m g.Member, obs g.ServiceObservation) {
	v := f.sample.Inspection
	s, d := v.Members[m], v.ServiceData[m]
	s.ServiceObservation, d.State = obs, obs
	v.Members[m], v.ServiceData[m] = s, d
}
func (f *pair) deliver(t *testing.T, accepted bool) bool {
	t.Helper()
	calls := 0
	ok := f.session.Deliver(t.Context(), f.Lifecycle, f.input, r.DatabaseLogin, f.db, func(_ r.SecretVersion, m g.Member) bool {
		calls++
		if m != f.db {
			t.Fatal("recipient")
		}
		return accepted
	})
	if calls > 1 || accepted && (calls == 1) != ok || !accepted && calls != 1 {
		t.Fatal("unexpected adapter invocation", calls)
	}
	return ok
}

func TestManagedPairLifecycle(t *testing.T) {
	f := managedPair(t)
	ctx := t.Context()
	if f.Status(ctx, f.input).State != "stopped" || !f.deliver(t, true) || f.deliver(t, true) {
		t.Fatal("delivery")
	}
	step := func(l *r.Lifecycle, action, service string) {
		t.Helper()
		if got := l.Advance(ctx, f.input); got != (g.Step{Action: action, Service: service}) {
			t.Fatal(action, service, got)
		}
	}
	ready := g.ServiceObservation{Execution: g.ExecutionRunning, Health: g.HealthReady}
	stopped := g.ServiceObservation{Execution: g.ExecutionStopped}
	step(f.Lifecycle, "start", "database")
	f.state(f.db, ready)
	step(f.Lifecycle, "start", "web")
	f.state(f.web, ready)
	step(f.Lifecycle, "done", "")
	if f.Status(ctx, f.input).State != "ready" {
		t.Fatal("readiness")
	}
	f.row.Grants = nil
	f.row.UpdatedAt = f.clock()
	if err := f.manager.Repository.Save(ctx, f.row); err != nil {
		t.Fatal(err)
	}
	for m, d := range f.sample.Inspection.ServiceData {
		d.Revision = f.row.Snapshot()
		f.sample.Inspection.ServiceData[m] = d
	}
	if f.Status(ctx, f.input).State != "unknown" {
		t.Fatal("stale status")
	}
	stop, err := f.StopManaged()
	if err != nil {
		t.Fatal(err)
	}
	step(stop, "stop", "web")
	f.state(f.web, stopped)
	step(stop, "stop", "database")
	f.state(f.db, stopped)
	step(stop, "done", "")
	if !f.session.Stop() {
		t.Fatal("window")
	}
	if _, err = f.StopManaged(); err == nil {
		t.Fatal("restart via stop")
	}
}

func TestManagedPairRejects(t *testing.T) {
	for name, change := range map[string]func(*pair, *g.DataObservation){
		"missing":      func(_ *pair, d *g.DataObservation) { d.Attached = d.Attached[1:] },
		"excess":       func(_ *pair, d *g.DataObservation) { d.Attached = append(d.Attached, g.DataVolume{}) },
		"duplicate":    func(_ *pair, d *g.DataObservation) { d.Attached[1] = d.Attached[0] },
		"wrong role":   func(_ *pair, d *g.DataObservation) { d.Attached[0].Role = g.Data },
		"wrong target": func(_ *pair, d *g.DataObservation) { d.Attached[0].Target = "/other" },
		"writable media": func(_ *pair, d *g.DataObservation) {
			for j, v := range d.Attached {
				if v.Role == g.Media {
					d.Attached[j].Access = g.ReadWrite
				}
			}
		},
		"peer source": func(f *pair, d *g.DataObservation) {
			d.Attached[0].Source = f.sample.Inspection.ServiceData[f.db].Attached[0].Source
		},
		"not retained": func(_ *pair, d *g.DataObservation) { d.Retained = nil },
		"state disagreement": func(_ *pair, d *g.DataObservation) {
			d.State = g.ServiceObservation{Execution: g.ExecutionRunning, Health: g.HealthReady}
		},
		"unproven":          func(_ *pair, d *g.DataObservation) { d.IsolationVerified = false },
		"revision":          func(_ *pair, d *g.DataObservation) { d.Revision = "" },
		"app B same digest": func(f *pair, _ *g.DataObservation) { f.sample.Inspection.Current.App = "peer" },
		"other generation":  func(f *pair, _ *g.DataObservation) { f.sample.Inspection.Current.Generation[1]++ },
		"missing member":    func(f *pair, _ *g.DataObservation) { delete(f.sample.Inspection.ServiceData, f.db) },
		"foreign network":   func(f *pair, _ *g.DataObservation) { f.sample.Network = managedPair(t).ManagedID() },
		"not isolated":      func(f *pair, _ *g.DataObservation) { f.sample.Isolated = false },
		"stale":             func(f *pair, _ *g.DataObservation) { f.sample.Captured = f.clock().Add(-time.Second) },
		"expired":           func(f *pair, _ *g.DataObservation) { f.sample.Expires = f.clock() },
		"LAN":               func(f *pair, _ *g.DataObservation) { f.sample.Site.Enabled = true },
		"legacy shadow": func(f *pair, _ *g.DataObservation) {
			s := f.sample.Inspection.Members[f.db]
			s.Volumes = []r.Volume{}
			f.sample.Inspection.Members[f.db] = s
		},
		"publisher": func(f *pair, _ *g.DataObservation) { f.manager.KeyAllowed = nil },
	} {
		t.Run(name, func(t *testing.T) {
			for _, after := range []bool{false, true} {
				f := managedPair(t)
				if after && !f.deliver(t, true) {
					t.Fatal("initial delivery")
				}
				d := f.sample.Inspection.ServiceData[f.web]
				change(f, &d)
				f.sample.Inspection.ServiceData[f.web] = d
				if f.Status(t.Context(), f.input).State != "unknown" || f.deliver(t, true) || f.Advance(t.Context(), f.input).Action != "blocked" {
					t.Fatal("unsafe snapshot", after)
				}
			}
		})
	}
}

func TestManagedReceiptBinding(t *testing.T) {
	ctx := t.Context()
	for _, scenario := range []string{"no receipt", "failed", "replacement", "retired", "stopped", "regrant", "other attempt", "unconfirmed start"} {
		t.Run(scenario, func(t *testing.T) {
			f := managedPair(t)
			switch scenario {
			case "no receipt":
			case "failed":
				if f.deliver(t, false) {
					t.Fatal("failure accepted")
				}
				ref, v, ok := f.NewSecret(r.DatabaseLogin, f.spec.Revision, "database")
				if !ok {
					t.Fatal("reference")
				}
				f.session, ok = ref.Start(v, f.db.Instance)
				if !ok || f.deliver(t, true) {
					t.Fatal("uncertain replay")
				}
			case "other attempt":
				old := f.session
				f.session = managedPair(t).session
				if f.deliver(t, true) {
					t.Fatal("foreign session")
				}
				f.session = old
			default:
				if !f.deliver(t, true) {
					t.Fatal("delivery")
				}
				switch scenario {
				case "replacement":
					s := f.sample.Inspection.Members[f.db]
					s.ContainerID = "replacement"
					f.sample.Inspection.Members[f.db] = s
				case "retired":
					if !f.session.Stop() {
						t.Fatal("stop")
					}
				case "stopped":
					if _, err := f.StopManaged(); err != nil {
						t.Fatal(err)
					}
				case "unconfirmed start":
					f.state(f.db, g.ServiceObservation{Execution: g.ExecutionRunning, Health: g.HealthReady})
				case "regrant":
					f.row.UpdatedAt = f.clock()
					if err := f.manager.Repository.Save(ctx, f.row); err != nil {
						t.Fatal(err)
					}
					for m, d := range f.sample.Inspection.ServiceData {
						d.Revision = f.row.Snapshot()
						f.sample.Inspection.ServiceData[m] = d
					}
				}
			}
			if f.Advance(ctx, f.input).Action != "blocked" || f.deliver(t, true) {
				t.Fatal("unbound start or delivery")
			}
		})
	}
}

func TestManagedRecreateRetainsAreas(t *testing.T) {
	f := managedPair(t)
	ctx := t.Context()
	stop, err := f.StopManaged()
	if err != nil || stop.Advance(ctx, f.input).Action != "done" {
		t.Fatal("stop", err)
	}
	if f.deliver(t, true) {
		t.Fatal("retired start")
	}
	next, err := r.BeginManaged(f.manager, f.release, f.db.Instance, f.spec, f.clock)
	if err != nil {
		t.Fatal(err)
	}
	if next.ManagedID() == f.ManagedID() || next.Status(ctx, f.input).State != "unknown" {
		t.Fatal("old network")
	}
	f.sample.Network = next.ManagedID()
	f.Lifecycle = next
	v := f.sample.Inspection
	old, areas := v.Members[f.db], v.ServiceData[f.db]
	detached := areas
	detached.State = g.ServiceObservation{Execution: g.ExecutionAbsent}
	detached.Attached = []g.DataVolume{}
	v.Members[f.db] = r.MemberState{ServiceObservation: detached.State}
	v.ServiceData[f.db] = detached
	if f.deliver(t, true) || f.Advance(ctx, f.input) != (g.Step{Action: "create", Service: "database"}) {
		t.Fatal("detached")
	}
	old.ContainerID = "recreated"
	v.Members[f.db], v.ServiceData[f.db] = old, areas
	if f.deliver(t, true) {
		t.Fatal("old window")
	}
	ref, version, ok := f.NewSecret(r.DatabaseLogin, f.spec.Revision, "database")
	if !ok {
		t.Fatal("new reference")
	}
	f.session, ok = ref.Start(version, f.db.Instance)
	if !ok || !f.deliver(t, true) || f.Advance(ctx, f.input) != (g.Step{Action: "start", Service: "database"}) {
		t.Fatal("recreate")
	}
}

func TestManagedBinding(t *testing.T) {
	f := managedPair(t)
	i := f.db.Instance
	for _, field := range []string{"app", "generation", "archive", "source", "recipient"} {
		spec := f.spec
		id := i
		switch field {
		case "app":
			id.App = "peer"
		case "generation":
			id.Generation[0]++
		case "archive":
			id.Digest = "invalid"
		case "source":
			spec.Areas = spec.Areas[1:]
		case "recipient":
			spec.Recipients = map[string]r.SecretPurpose{"peer": r.ServiceLogin}
		}
		if _, err := r.BeginManaged(f.manager, f.release, id, spec, f.clock); err == nil {
			t.Fatal(field)
		}
	}
}

func TestManagedCopiesShareContainerHistory(t *testing.T) {
	for _, scenario := range []string{"same", "replacement", "stop replacement", "stop same", "stop after delivery"} {
		t.Run(scenario, func(t *testing.T) {
			ctx := t.Context()
			f := managedPair(t)
			early := *f.Lifecycle
			if !f.deliver(t, true) {
				t.Fatal("delivery")
			}
			if scenario != "stop after delivery" {
				if got := f.Advance(ctx, f.input); got != (g.Step{Action: "start", Service: "database"}) {
					t.Fatal(got)
				}
			}
			f.state(f.db, g.ServiceObservation{Execution: g.ExecutionRunning, Health: g.HealthReady})
			current, other := &early, f.Lifecycle
			want := g.Step{Action: "start", Service: "web"}
			if scenario != "same" && scenario != "replacement" {
				stop, err := early.StopManaged()
				if err != nil {
					t.Fatal(err)
				}
				copyStop := *stop
				current, other = stop, &copyStop
				want = g.Step{Action: "stop", Service: "database"}
			}
			if scenario == "same" || scenario == "stop same" {
				if got := current.Advance(ctx, f.input); got != want {
					t.Fatal(got)
				}
				return
			}
			original := f.sample.Inspection.Members[f.db]
			swapped := original
			swapped.ContainerID = "replacement"
			f.sample.Inspection.Members[f.db] = swapped
			if got := current.Advance(ctx, f.input); got.Action != "blocked" {
				t.Fatal("replacement accepted", got)
			}
			f.sample.Inspection.Members[f.db] = original
			if got := other.Advance(ctx, f.input); got.Action != "blocked" {
				t.Fatal("attempt revived", got)
			}
		})
	}
}

// The web container does not exist at delivery. Only Advance can pin its ID.
func TestManagedCopyBeforeCreate(t *testing.T) {
	ctx := t.Context()
	f := managedPair(t)
	early := *f.Lifecycle
	v := f.sample.Inspection
	web, areas := v.Members[f.web], v.ServiceData[f.web]
	absent := g.ServiceObservation{Execution: g.ExecutionAbsent}
	detached := areas
	detached.State, detached.Attached = absent, []g.DataVolume{}
	v.Members[f.web], v.ServiceData[f.web] = r.MemberState{ServiceObservation: absent}, detached
	if !f.deliver(t, true) || f.Advance(ctx, f.input) != (g.Step{Action: "start", Service: "database"}) {
		t.Fatal("dependency")
	}
	ready := g.ServiceObservation{Execution: g.ExecutionRunning, Health: g.HealthReady}
	f.state(f.db, ready)
	if got := early.Advance(ctx, f.input); got != (g.Step{Action: "create", Service: "web"}) {
		t.Fatal(got)
	}
	v.Members[f.web], v.ServiceData[f.web] = web, areas
	if got := f.Advance(ctx, f.input); got != (g.Step{Action: "start", Service: "web"}) {
		t.Fatal(got)
	}
	web.ContainerID = "replacement"
	v.Members[f.web] = web
	f.state(f.web, ready)
	if early.Status(ctx, f.input).State != "unknown" || early.Advance(ctx, f.input).Action != "blocked" {
		t.Fatal("replacement confirmed through early copy")
	}
}
