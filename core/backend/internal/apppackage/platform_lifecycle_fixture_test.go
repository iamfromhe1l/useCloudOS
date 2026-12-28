package apppackage_test

import (
	"context"
	"encoding/json"
	"fmt"
	"net/netip"
	"strings"
	"testing"

	"usecloudos/backend/internal/appmanager"
	r "usecloudos/backend/internal/appmanager/groupreview"
	"usecloudos/backend/internal/apppackage"
	g "usecloudos/backend/internal/manifest/groupcandidate"
	"usecloudos/backend/internal/registrytest"
)

// Carry one synthetic store across two reviewed starts. Sentinels represent
// retained test bytes only. Neither retention nor a pinned image
// proves backup or rollback. Await typed recovery evidence for both.
func TestPlatformLifecycleAcrossStarts(t *testing.T) {
	ctx := t.Context()
	f := managedPair(t)
	i := f.db.Instance
	peer := i
	peer.App = "other-app"
	raw, _, _ := f.release.Declaration()
	c, err := g.ParseGroupCandidate(raw)
	if err != nil {
		t.Fatal(err)
	}
	plan, err := c.PlanServiceData(i, f.spec.Requirements, f.spec.Areas)
	if err != nil {
		t.Fatal(err)
	}
	if plan.Volumes(g.Member{Instance: peer, Service: "database"}) != nil {
		t.Fatal("foreign volume projection")
	}
	if _, err := r.BeginManaged(f.manager, f.release, peer, f.spec, f.clock); err == nil {
		t.Fatal("same archive cannot bind another app")
	}

	// Independent layout expectations for the signed pair, not a copy of plan.Volumes.
	want := map[g.DataRole]g.DataVolume{
		g.Config: {Source: g.AreaID{2}, Role: g.Config, Target: "/config", Access: g.ReadWrite},
		g.Cache:  {Source: g.AreaID{3}, Role: g.Cache, Target: "/cache", Access: g.ReadWrite},
		g.Media:  {Source: g.AreaID{4}, Role: g.Media, Target: "/media", Access: g.ReadOnly},
		g.Data:   {Source: g.AreaID{1}, Role: g.Data, Target: "/data", Access: g.ReadWrite},
	}
	store := map[g.AreaID]string{{4}: "existing synthetic media"}
	checkAreas := func(first bool) {
		t.Helper()
		seen := map[g.DataRole]bool{}
		for m, d := range f.sample.Inspection.ServiceData {
			for _, v := range d.Attached {
				if seen[v.Role] || want[v.Role] != v || (m == f.db) != (v.Role == g.Data) {
					t.Fatal("owner, role, access or source changed")
				}
				seen[v.Role] = true
				if v.Role == g.Media {
					if store[v.Source] != "existing synthetic media" {
						t.Fatal("media changed")
					}
					continue
				}
				marker := m.Service + "/" + string(v.Role)
				if first {
					store[v.Source] = marker
				}
				if store[v.Source] != marker {
					t.Fatal("sentinel lost")
				}
			}
		}
		if len(seen) != 4 {
			t.Fatal("incomplete layout")
		}
	}
	step := func(l *r.Lifecycle, action, service string) {
		t.Helper()
		if l.Advance(ctx, f.input) != (g.Step{Action: action, Service: service}) {
			t.Fatal("unexpected proposal", action, service)
		}
	}
	if !f.session.Stop() {
		t.Fatal("retire helper window")
	}
	ready := g.ServiceObservation{Execution: g.ExecutionRunning, Health: g.HealthReady}
	stopped := g.ServiceObservation{Execution: g.ExecutionStopped}
	var previous r.AppSession
	for cycle := 0; cycle < 2; cycle++ {
		if cycle == 1 {
			next, err := r.BeginManaged(f.manager, f.release, i, f.spec, f.clock)
			if err != nil || next.ManagedID() == f.sample.Network || next.Status(ctx, f.input).State != "unknown" {
				t.Fatal("old isolation accepted")
			}
			f.Lifecycle = next
			f.sample.Network = next.ManagedID()
			v := f.sample.Inspection
			member, data := v.Members[f.db], v.ServiceData[f.db]
			detached := data
			detached.State = g.ServiceObservation{Execution: g.ExecutionAbsent}
			detached.Attached = []g.DataVolume{}
			v.Members[f.db] = r.MemberState{ServiceObservation: detached.State}
			v.ServiceData[f.db] = detached
			step(next, "create", "database")
			member.ContainerID = "synthetic-replacement"
			v.Members[f.db], v.ServiceData[f.db] = member, data
		}
		ref, old, ok := f.NewSecret(r.DatabaseLogin, f.spec.Revision, f.db.Service)
		if !ok {
			t.Fatal("declaration")
		}
		version, ok := ref.Rotate(old)
		if !ok {
			t.Fatal("rotation")
		}
		if _, ok := ref.Start(old, i); ok {
			t.Fatal("old version")
		}
		if _, ok := ref.Start(version, peer); ok {
			t.Fatal("foreign secret")
		}
		session, ok := ref.Start(version, i)
		if !ok {
			t.Fatal("window")
		}
		called := 0
		const marker = "adapter-only-synthetic-marker"
		values := map[r.SecretVersion]string{version: marker}
		accept := func(k r.SecretVersion, to g.Member) bool {
			called++
			return to == f.db && values[k] == marker
		}
		if session.Deliver(ctx, f.Lifecycle, f.input, r.DatabaseLogin, f.web, accept) || called != 0 {
			t.Fatal("frontend received database credential")
		}
		if !session.Deliver(ctx, f.Lifecycle, f.input, r.DatabaseLogin, f.db, accept) || called != 1 {
			t.Fatal("delivery")
		}
		step(f.Lifecycle, "start", "database")
		f.state(f.db, ready)
		step(f.Lifecycle, "start", "web")
		f.state(f.web, ready)

		status := f.Status(ctx, f.input)
		if status.State != "ready" {
			t.Fatal("not ready")
		}
		checkAreas(cycle == 0)
		if fmt.Sprintf("%v %v %v", ref, version, session) != "[secret reference] [secret version] [secret session]" {
			t.Fatal("unsafe reference diagnostics")
		}
		diagnostic := []any{status, ref, version, session}
		encoded, err := json.Marshal(diagnostic)
		if err != nil || strings.Contains(string(encoded), marker) || strings.Contains(fmt.Sprint(diagnostic), marker) {
			t.Fatal("diagnostic exposure")
		}

		f.sample.Isolated = false
		if f.Status(ctx, f.input).State != "unknown" {
			t.Fatal("missing isolation")
		}
		f.sample.Isolated = true
		selection := r.LANSelection{Revision: f.spec.Revision, LAN: netip.MustParsePrefix("192.168.1.0/24"), Listener: netip.MustParseAddr("192.168.1.10"), Target: g.LocalRoute{Frontend: f.web, Port: 8080}}
		f.sample.Selection = selection
		f.sample.Site = g.LocalHTTPS{Instance: i, Enabled: true, LAN: selection.LAN, Listener: selection.Listener, DedicatedListener: true, CertificateVerified: true, IsolationVerified: true, PlacementVerified: true, AdminEnrolled: true}
		if f.Status(ctx, f.input).State != "unknown" {
			t.Fatal("unexpected LAN opt-in")
		}
		f.sample.Site = g.LocalHTTPS{}
		f.sample.Selection = r.LANSelection{}
		if f.Status(ctx, f.input).State != "ready" {
			t.Fatal("offline readiness not restored")
		}
		ingress, login, ws, view := platformLAN(t, f)
		sample := func(context.Context) (r.NetworkObservation, error) { return view, nil }
		check := func(match bool) {
			t.Helper()
			for _, x := range []r.AppExchange{login, ws} {
				finding := ingress.ReviewExchange(ctx, x, sample)
				if (finding == r.OfflineMatch) != match || strings.Contains(fmt.Sprint(finding), marker) {
					t.Fatal("unexpected exchange result")
				}
			}
		}
		check(true)
		if cycle == 1 {
			oldWS := ws
			oldWS.Session = previous
			if previous.Network == ws.Network || ingress.ReviewExchange(ctx, oldWS, sample) == r.OfflineMatch {
				t.Fatal("previous session reused after recreation")
			}
		}
		previous = ws.Session
		expires := view.Expires
		view.Expires = f.clock()
		check(false)
		view.Expires = expires
		db := view.Inspection.Members[f.db]
		replacement := db
		replacement.ContainerID = "other-container"
		view.Inspection.Members[f.db] = replacement
		check(false)
		view.Inspection.Members[f.db] = db
		check(true)
		if cycle == 1 {
			f.row.Grants = nil
			if err := f.manager.Repository.Save(ctx, f.row); err != nil {
				t.Fatal(err)
			}
			if f.Status(ctx, f.input).State != "unknown" {
				t.Fatal("grant loss")
			}
			check(false)
			ingress.RevokeLAN()
			if ingress.ReviewExchange(ctx, ws, sample) != r.Disabled {
				t.Fatal("revoked selection")
			}
		}
		stop, err := f.StopManaged()
		if err != nil {
			t.Fatal(err)
		}
		check(false)
		if !ref.Revoke(version) || session.Deliver(ctx, f.Lifecycle, f.input, r.DatabaseLogin, f.db, accept) || called != 1 {
			t.Fatal("retired credential")
		}
		step(stop, "stop", "web")
		f.state(f.web, stopped)
		step(stop, "stop", "database")
		f.state(f.db, stopped)
		step(stop, "done", "")
		checkAreas(false)
		f.row.Status = "stopped"
		if err := f.manager.Repository.Save(ctx, f.row); err != nil {
			t.Fatal(err)
		}
	}
}

// A signed declaration fixes the app ID. Exercise different signed apps in
// one registry, and the exact same archive in independent installations.
func TestPlatformLifecycleIndependentPeers(t *testing.T) {
	for _, same := range []bool{false, true} {
		t.Run(map[bool]string{true: "same archive", false: "same registry"}[same], func(t *testing.T) {
			ctx := t.Context()
			a := managedPair(t)
			b := platformPeer(t, a, same)
			if (a.db.Instance.Digest == b.db.Instance.Digest) != same || (a.db.Instance.App == b.db.Instance.App) != same || a.ManagedID() == b.ManagedID() {
				t.Fatal("incorrect fixture binding")
			}
			if err := a.spec.Retained.CheckDisjoint(b.spec.Retained); err != nil {
				t.Fatal(err)
			}
			for _, pairing := range [][2]*pair{{a, b}, {b, a}} {
				own, other := pairing[0], pairing[1]
				if own.Status(ctx, own.input).State != "stopped" {
					t.Fatal("peer not independently reviewable")
				}
				if own.Status(ctx, other.input).State != "unknown" {
					t.Fatal("peer network accepted")
				}
				// Keep the receiving installation's own member, revision and network.
				// Only the backing comes from the other independently valid observation.
				data := own.sample.Inspection.ServiceData
				saved := data[own.db]
				swapped := saved
				foreign := other.sample.Inspection.ServiceData[other.db]
				swapped.Attached, swapped.Retained = foreign.Attached, foreign.Retained
				data[own.db] = swapped
				if own.Status(ctx, own.input).State != "unknown" || own.deliver(t, true) {
					t.Fatal("foreign data accepted")
				}
				data[own.db] = saved
				if other.session.Deliver(ctx, own.Lifecycle, own.input, r.DatabaseLogin, own.db, func(r.SecretVersion, g.Member) bool { t.Fatal("peer adapter invoked"); return false }) {
					t.Fatal("foreign credential accepted")
				}
			}
			for _, p := range []*pair{a, b} {
				if !p.deliver(t, true) || p.Advance(ctx, p.input) != (g.Step{Action: "start", Service: "database"}) {
					t.Fatal("own start failed after denied cross-delivery")
				}
				p.state(p.db, g.ServiceObservation{Execution: g.ExecutionRunning, Health: g.HealthReady})
			}
			if same {
				for _, p := range []*pair{a, b} {
					if p.Advance(ctx, p.input) != (g.Step{Action: "start", Service: p.web.Service}) {
						t.Fatal("peer frontend start")
					}
					p.state(p.web, g.ServiceObservation{Execution: g.ExecutionRunning, Health: g.HealthReady})
				}
				pa, _, wa, va := platformLAN(t, a)
				pb, _, wb, vb := platformLAN(t, b)
				sa := func(context.Context) (r.NetworkObservation, error) { return va, nil }
				sb := func(context.Context) (r.NetworkObservation, error) { return vb, nil }
				if pa.ReviewExchange(ctx, wa, sa) != r.OfflineMatch || pb.ReviewExchange(ctx, wb, sb) != r.OfflineMatch {
					t.Fatal("independent opt-in")
				}
				foreign := wa
				foreign.Session = wb.Session
				if pa.ReviewExchange(ctx, foreign, sa) == r.OfflineMatch || pb.ReviewExchange(ctx, wa, sa) == r.OfflineMatch {
					t.Fatal("peer session accepted")
				}
				pa.RevokeLAN()
				if pa.ReviewExchange(ctx, wa, sa) != r.Disabled || pb.ReviewExchange(ctx, wb, sb) != r.OfflineMatch {
					t.Fatal("independent withdrawal")
				}
			}
			if !a.session.Stop() || !b.session.Stop() {
				t.Fatal("independent window teardown")
			}
		})
	}
}

func platformPeer(t *testing.T, a *pair, same bool) *pair {
	t.Helper()
	ctx := t.Context()
	b := &pair{manager: a.manager, clock: a.clock, release: a.release}
	roots := a.sample.Inspection.Roots
	if same {
		roots.AppData = "/fixture/second/apps"
		b.manager = &appmanager.Manager{Repository: registrytest.New(), DataRoot: roots.AppData, KeyAllowed: a.manager.KeyAllowed, ResolveTrust: a.manager.ResolveTrust}
	} else {
		b.release = apppackage.ReviewedImmichFixture(t).Evidence
	}
	raw, digest, sig := b.release.Declaration()
	c, err := g.ParseGroupCandidate(raw)
	if err != nil {
		t.Fatal(err)
	}
	i := g.Instance{App: c.Metadata.ID, Version: c.Metadata.Version, Digest: digest, Generation: [16]byte{2}}
	b.db = g.Member{Instance: i, Service: "database"}
	b.web = g.Member{Instance: i, Service: c.Runtime.Group.FrontendService}
	b.row = a.row
	b.row.Manifest.Metadata = c.Metadata
	b.row.Manifest.Runtime.Type = c.Runtime.Type
	b.row.Manifest.Permissions = c.Permissions
	b.row.Grants = c.Permissions
	b.row.DataPath = roots.AppData + "/" + i.App
	b.row.Digest, b.row.ContentDigest, b.row.PublisherKey, b.row.PublisherName = digest, sig.Digest, sig.KeyID, sig.PublisherName
	if err := b.manager.Repository.Save(ctx, b.row); err != nil {
		t.Fatal(err)
	}
	b.spec = r.ManagedSpec{Revision: b.row.Snapshot(), Recipients: map[string]r.SecretPurpose{"database": r.DatabaseLogin}}
	v := r.Inspection{Current: i, Roots: roots, Members: map[g.Member]r.MemberState{}, ServiceData: map[g.Member]g.DataObservation{}}
	for _, service := range c.Runtime.Group.Services {
		m := g.Member{Instance: i, Service: service.ID}
		state := g.ServiceObservation{Execution: g.ExecutionStopped}
		v.Members[m] = r.MemberState{ServiceObservation: state, ContainerID: "peer-" + m.Service, Image: service.Image, NetworkMode: "none", RestartPolicy: "no"}
		v.ServiceData[m] = g.DataObservation{Revision: b.spec.Revision, State: state, IsolationVerified: true, Retained: []g.AreaID{}, Attached: []g.DataVolume{}}
	}
	for j, q := range a.spec.Requirements {
		if q.Service == a.web.Service {
			q.Service = b.web.Service
		}
		if !same && q.Role == g.Cache {
			q.Service = "immich-machine-learning"
		}
		id := g.AreaID{2, byte(j + 1)}
		b.spec.Requirements = append(b.spec.Requirements, q)
		b.spec.Areas = append(b.spec.Areas, g.ServiceArea{App: i.App, Generation: i.Generation, Service: q.Service, Role: q.Role, Source: id})
		m := g.Member{Instance: i, Service: q.Service}
		d := v.ServiceData[m]
		d.Retained = append(d.Retained, id)
		d.Attached = append(d.Attached, g.DataVolume{Source: id, Role: q.Role, Access: q.Access, Target: q.Target})
		v.ServiceData[m] = d
	}
	plan, err := c.PlanServiceData(i, b.spec.Requirements, b.spec.Areas)
	if err != nil {
		t.Fatal(err)
	}
	rows, err := b.manager.Repository.List(ctx)
	if err != nil {
		t.Fatal(err)
	}
	b.spec.Retained, err = plan.CheckPlacement(roots, rows)
	if err != nil {
		t.Fatal(err)
	}
	b.Lifecycle, err = r.BeginManaged(b.manager, b.release, i, b.spec, b.clock)
	if err != nil {
		t.Fatal(err)
	}
	b.sample = r.NetworkObservation{Network: b.ManagedID(), Isolated: true}
	b.sample.Inspection = v
	b.sample.Captured, b.sample.Expires = a.sample.Captured, a.sample.Expires
	b.input = r.Inspection{Sample: func(context.Context) (r.NetworkObservation, error) { return b.sample, nil }}
	ref, ver, ok := b.NewSecret(r.DatabaseLogin, b.spec.Revision, b.db.Service)
	if !ok {
		t.Fatal("peer declaration")
	}
	b.session, ok = ref.Start(ver, i)
	if !ok {
		t.Fatal("peer session")
	}
	return b
}

// Finish each independently reviewed start with explicit consent. These are
// semantic observations only, with no real listener or browser session.
func platformLAN(t *testing.T, f *pair) (r.ManagedIngress, r.AppExchange, r.AppExchange, r.NetworkObservation) {
	t.Helper()
	ctx := t.Context()
	f.row.Status = "running"
	if err := f.manager.Repository.Save(ctx, f.row); err != nil {
		t.Fatal(err)
	}
	scope := r.LANSelection{Revision: f.spec.Revision, LAN: netip.MustParsePrefix("192.168.1.0/24"), Listener: netip.MustParseAddr("192.168.1.2"), Target: g.LocalRoute{Frontend: f.web, Port: 8080}}
	if _, ok := f.FinishManagedIngress(ctx, r.LANSelection{}, f.input.Sample); ok {
		t.Fatal("default enabled")
	}
	p, ok := f.FinishManagedIngress(ctx, scope, f.input.Sample)
	if !ok {
		t.Fatal("opt-in")
	}
	v := f.sample
	v.Selection = scope
	v.CoreOrigin = "https://core.home.arpa"
	v.Site = g.LocalHTTPS{Instance: f.web.Instance, Enabled: true, DedicatedListener: true, CertificateVerified: true, IsolationVerified: true, PlacementVerified: true, AdminEnrolled: true, LAN: scope.LAN, Listener: scope.Listener}

	host := fmt.Sprintf("app-%x.home.arpa", f.web.Instance.Generation)
	login := r.AppExchange{Network: f.ManagedID(), Target: scope.Target, TLS: g.DirectTLS{HandshakeComplete: true, Peer: netip.MustParseAddr("192.168.1.8"), Local: netip.AddrPortFrom(scope.Listener, 443), Host: host, SNI: host}, Origin: "https://" + host, Root: "/", Method: "POST", HeaderNames: []string{"Origin"}}
	ws := login
	ws.Method = "GET"
	ws.Session = r.AppSession{Network: f.ManagedID(), Recipient: f.web, Verified: true, HostOnly: true}
	ws.UpgradeVerified = true
	ws.HeaderNames = []string{"Origin", "Cookie", "Connection", "Upgrade", "Sec-WebSocket-Key", "Sec-WebSocket-Version"}
	return p, login, ws, v
}
