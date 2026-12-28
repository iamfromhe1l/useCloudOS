package groupreview

import (
	"context"
	"encoding/json"
	"fmt"
	"net/netip"
	"os"
	"testing"
	"time"

	g "usecloudos/backend/internal/manifest/groupcandidate"
)

type networkFixture struct {
	profile   PrivateProfile
	view      NetworkObservation
	login, ws AppExchange
	flow      PrivateFlow
	now       time.Time
}

func (f *networkFixture) clock() time.Time                                   { return f.now }
func (f *networkFixture) sample(context.Context) (NetworkObservation, error) { return f.view, nil }

// Reuse the synthetic post-bind fixture. Neither a real distribution nor a
// live platform observation is consumed by these tests.
func privateFixture(t *testing.T, app string, gen byte, enabled bool) *networkFixture {
	t.Helper()
	l, v := secretFixture(t, app)
	raw, err := os.ReadFile("../../apppackage/testdata/immich-v3.4.2/candidate.yaml")
	if err != nil {
		t.Fatal(err)
	}
	c, err := g.ParseGroupCandidate(raw)
	if err != nil {
		t.Fatal(err)
	}
	c.Metadata.ID = app
	l.candidate = c
	l.instance.Generation[0] = gen
	i := l.instance
	v.Current = i
	members := map[g.Member]MemberState{}
	for m, s := range v.Members {
		m.Instance = i
		for k := range s.Volumes {
			s.Volumes[k].Owner = m
		}
		s.Execution = g.ExecutionRunning
		s.Health = g.HealthReady
		members[m] = s
	}
	v.Members = members
	repo := l.manager.Repository
	row, err := repo.Get(t.Context(), app)
	if err != nil {
		t.Fatal(err)
	}
	row.Status = "running"
	if err := repo.Save(t.Context(), row); err != nil {
		t.Fatal(err)
	}
	netPlan, err := c.PlanNetwork(i, g.DataOwners{Media: "immich-server", Postgres: "database", ModelCache: "immich-machine-learning"}, g.PrivateServices{Queue: "redis", QueuePort: 6379, DatabasePort: 5432, ModelPort: 3003})
	if err != nil {
		t.Fatal(err)
	}
	ingress := Ingress{group: l.deployment, network: netPlan}
	site := g.LocalHTTPS{Instance: i, Enabled: true, DedicatedListener: true, CertificateVerified: true, IsolationVerified: true, PlacementVerified: true, AdminEnrolled: true, LAN: netip.MustParsePrefix("192.168.1.0/24"), Listener: netip.MustParseAddr("192.168.1.2")}
	web := g.Member{Instance: i, Service: "immich-server"}
	selection := LANSelection{Revision: row.Snapshot(), LAN: site.LAN, Listener: site.Listener, Target: g.LocalRoute{Frontend: web, Port: 2283}}
	consent := LANSelection{}
	if enabled {
		consent = selection
	}
	p, ok := ingress.PrivateProfile(row.Snapshot(), consent)
	if !ok {
		t.Fatal("profile")
	}
	now := time.Unix(110, 0)
	view := NetworkObservation{Network: p.ID(), Isolated: true, LANObservation: LANObservation{Site: site, Selection: selection, Inspection: v, CoreOrigin: "https://core.home.arpa", Captured: now, Expires: now.Add(time.Second)}}
	host := netPlan.Hostname()
	tls := g.DirectTLS{HandshakeComplete: true, Peer: netip.MustParseAddr("192.168.1.10"), Local: netip.AddrPortFrom(site.Listener, 443), Host: host, SNI: host}
	login := AppExchange{Network: p.ID(), Target: selection.Target, TLS: tls, Origin: "https://" + host, Root: "/", Method: "POST", HeaderNames: []string{"Origin"}}
	ws := login
	ws.Method = "GET"
	ws.UpgradeVerified = true
	ws.Session = AppSession{Network: p.ID(), Recipient: web, Verified: true, HostOnly: true}
	ws.HeaderNames = []string{"Origin", "Connection", "Upgrade", "Cookie", "Sec-WebSocket-Version", "Sec-WebSocket-Key"}
	return &networkFixture{p, view, login, ws, PrivateFlow{p.ID(), web, g.Member{Instance: i, Service: "database"}, 5432}, now}
}

func TestPrivateReview(t *testing.T) {
	ctx := t.Context()
	a := privateFixture(t, "app-a", 1, true)
	b := privateFixture(t, "app-b", 2, true)
	off := privateFixture(t, "app-a", 1, false)
	if a.profile.ID() == off.profile.ID() || a.flow.From.Instance.Digest != b.flow.From.Instance.Digest {
		t.Fatal("identity fixture")
	}
	if off.profile.ReviewExchange(ctx, off.login, off.clock, off.sample) != Disabled || off.profile.ReviewTCP(ctx, off.flow, off.clock, off.sample) != OfflineMatch {
		t.Fatal("default isolation")
	}
	for _, f := range []*networkFixture{a, b} {
		for _, x := range []AppExchange{f.login, f.ws} {
			if f.profile.ReviewExchange(ctx, x, f.clock, f.sample) != OfflineMatch {
				t.Fatal("upstream observation")
			}
		}
	}
	for name, port := range map[string]uint16{"database": 5432, "redis": 6379, "immich-machine-learning": 3003} {
		flow := a.flow
		flow.To.Service = name
		flow.Port = port
		if a.profile.ReviewTCP(ctx, flow, a.clock, a.sample) != OfflineMatch {
			t.Fatal(name)
		}
		flow.Port++
		if a.profile.ReviewTCP(ctx, flow, a.clock, a.sample) == OfflineMatch {
			t.Fatal("port")
		}
	}
	for _, change := range []func(*PrivateFlow){
		func(f *PrivateFlow) { f.Network = b.profile.ID() },
		func(f *PrivateFlow) { f.To = b.flow.To },
		func(f *PrivateFlow) { f.From = b.flow.From },
		func(f *PrivateFlow) { f.To.Instance.Generation[0]++ },
		func(f *PrivateFlow) { f.To.Service = "host" },
		func(f *PrivateFlow) { f.From, f.To = f.To, f.From },
	} {
		f := a.flow
		change(&f)
		if a.profile.ReviewTCP(ctx, f, a.clock, a.sample) == OfflineMatch {
			t.Fatal("foreign flow")
		}
	}
	p := a.profile
	p.RevokeLAN()
	if a.profile.ReviewExchange(ctx, a.ws, a.clock, a.sample) != Disabled || p.ReviewTCP(ctx, a.flow, a.clock, a.sample) != OfflineMatch {
		t.Fatal("LAN withdrawal")
	}
	retained := p.state.ingress.group.retained
	p.Stop()
	if a.profile.ReviewTCP(ctx, a.flow, a.clock, a.sample) == OfflineMatch || p.state.ingress.group.retained != retained {
		t.Fatal("stop")
	}
	if b.profile.ReviewExchange(ctx, b.ws, b.clock, b.sample) != OfflineMatch {
		t.Fatal("sibling affected")
	}
}

func TestPrivateExchangeBoundary(t *testing.T) {
	a := privateFixture(t, "app-a", 1, true)
	b := privateFixture(t, "app-b", 2, true)
	ctx := t.Context()
	for name, change := range map[string]func(*AppExchange){
		"origin":     func(x *AppExchange) { x.Origin = b.login.Origin },
		"authority":  func(x *AppExchange) { x.TLS.Host = b.login.TLS.Host },
		"public":     func(x *AppExchange) { x.TLS.Peer = netip.MustParseAddr("203.0.113.3") },
		"dependency": func(x *AppExchange) { x.Target.Frontend = a.flow.To },
		"other app":  func(x *AppExchange) { x.Target = b.login.Target },
		"port":       func(x *AppExchange) { x.Target.Port++ },
		"root":       func(x *AppExchange) { x.Root = "/?token=synthetic-marker" },
		"session":    func(x *AppExchange) { x.Session = b.ws.Session },
		"recipient":  func(x *AppExchange) { x.Session.Recipient = a.flow.To },
		"cookie":     func(x *AppExchange) { x.Session.HostOnly = false },
		"unknown":    func(x *AppExchange) { x.Session.Verified = false },
		"upgrade":    func(x *AppExchange) { x.UpgradeVerified = false },
		"forwarded":  func(x *AppExchange) { x.HeaderNames[1] = "X-Forwarded-Host" },
		"duplicate":  func(x *AppExchange) { x.HeaderNames[1] = "Origin" },
		"core":       func(x *AppExchange) { x.HeaderNames[1] = "X-Usecloud-User" },
	} {
		t.Run(name, func(t *testing.T) {
			x := a.ws
			x.HeaderNames = append([]string(nil), x.HeaderNames...)
			change(&x)
			result := a.profile.ReviewExchange(ctx, x, a.clock, a.sample)
			if result == OfflineMatch {
				t.Fatal("unexpected match")
			}
			raw, err := json.Marshal(x)
			if err != nil || string(raw) != "{}" || fmt.Sprintf("%#v", x) != "[app exchange]" {
				t.Fatal("diagnostic exposure")
			}
		})
	}
	for _, header := range []string{"Cookie", "Authorization", "Forwarded", "X-Usecloud-Role"} {
		x := a.login
		x.HeaderNames = []string{"Origin", header}
		if a.profile.ReviewExchange(ctx, x, a.clock, a.sample) != Unsupported {
			t.Fatal("unexpected identity")
		}
	}
}

func TestPrivateWithdrawal(t *testing.T) {
	ctx := t.Context()
	for name, change := range map[string]func(*networkFixture){
		"no isolation":   func(f *networkFixture) { f.view.Isolated = false },
		"foreign sample": func(f *networkFixture) { f.view.Network = NetworkID{} },
		"stale":          func(f *networkFixture) { f.view.Expires = f.now },
		"missing":        func(f *networkFixture) { delete(f.view.Inspection.Members, f.flow.To) },
		"stopped": func(f *networkFixture) {
			m := f.view.Inspection.Members[f.flow.To]
			m.Execution = g.ExecutionStopped
			m.Health = g.HealthUnknown
			f.view.Inspection.Members[f.flow.To] = m
		},
		"shutdown": func(f *networkFixture) { f.profile.Stop() },
		"publisher": func(f *networkFixture) {
			f.profile.state.ingress.group.manager.KeyAllowed = func(context.Context, string) bool { return false }
		},
		"revision": func(f *networkFixture) {
			repo := f.profile.state.ingress.group.manager.Repository
			row, err := repo.Get(ctx, "app-a")
			if err != nil {
				t.Fatal(err)
			}
			row.UpdatedAt = f.now
			if err := repo.Save(ctx, row); err != nil {
				t.Fatal(err)
			}
		},
	} {
		t.Run(name, func(t *testing.T) {
			f := privateFixture(t, "app-a", 1, true)
			change(f)
			if f.profile.ReviewTCP(ctx, f.flow, f.clock, f.sample) == OfflineMatch || f.profile.ReviewExchange(ctx, f.ws, f.clock, f.sample) == OfflineMatch {
				t.Fatal("stale access")
			}
		})
	}
	f := privateFixture(t, "app-a", 1, true)
	for _, change := range []func(*NetworkObservation){
		func(v *NetworkObservation) { v.Site.Enabled = false },
		func(v *NetworkObservation) { v.Site.DedicatedListener = false },
		func(v *NetworkObservation) { v.Selection.Revision = "changed" },
		func(v *NetworkObservation) { v.CoreOrigin = f.login.Origin },
		func(v *NetworkObservation) { v.Site.CertificateVerified = false },
		func(v *NetworkObservation) { v.Selection.Target.Frontend = f.flow.To },
	} {
		sample := func(context.Context) (NetworkObservation, error) { v := f.view; change(&v); return v, nil }
		if f.profile.ReviewExchange(ctx, f.login, f.clock, sample) == OfflineMatch {
			t.Fatal("invalid LAN evidence")
		}
	}
	calls := 0
	clock := func() time.Time {
		calls++
		if calls == 3 {
			return f.view.Expires
		}
		return f.now
	}
	if f.profile.ReviewExchange(ctx, f.ws, clock, f.sample) != Stale {
		t.Fatal("expiry during review")
	}
	if f.profile.ReviewExchange(ctx, f.ws, f.clock, func(context.Context) (NetworkObservation, error) { f.profile.RevokeLAN(); return f.view, nil }) == OfflineMatch {
		t.Fatal("withdrawn while sampling")
	}
}

func TestPrivateRestartAndCancellation(t *testing.T) {
	f := privateFixture(t, "app-a", 1, true)
	ctx, cancel := context.WithCancel(t.Context())
	if f.profile.ReviewTCP(ctx, f.flow, f.clock, func(context.Context) (NetworkObservation, error) { cancel(); return f.view, nil }) == OfflineMatch {
		t.Fatal("cancelled")
	}
	old := f.profile
	old.Stop()
	next, ok := old.state.ingress.PrivateProfile(old.state.revision, old.state.consent)
	if !ok || next.ID() == old.ID() {
		t.Fatal("start identity")
	}
	f.view.Network = next.ID()
	x := f.ws
	x.Network = next.ID()
	if next.ReviewExchange(t.Context(), x, f.clock, f.sample) == OfflineMatch {
		t.Fatal("previous session")
	}
	x.Session.Network = next.ID()
	if next.ReviewExchange(t.Context(), x, f.clock, f.sample) != OfflineMatch {
		t.Fatal("fresh observation")
	}
	member := f.view.Inspection.Members[f.flow.From]
	member.NetworkMode = "bridge"
	f.view.Inspection.Members[f.flow.From] = member
	if next.ReviewExchange(t.Context(), x, f.clock, f.sample) == OfflineMatch {
		t.Fatal("changed runtime isolation")
	}
}
