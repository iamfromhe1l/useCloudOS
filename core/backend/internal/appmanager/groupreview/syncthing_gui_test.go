package groupreview

import (
	"context"
	"encoding/json"
	"errors"
	"net/netip"
	"testing"
	"time"

	g "usecloudos/backend/internal/manifest/groupcandidate"
	"usecloudos/backend/internal/registry"
)

// Exercise only the existing comparison boundary. Even the control must
// stop at publisher verification. No image layout or login is attested.
func TestSyncthingGUIBoundary(t *testing.T) {
	f := syncApp(t, "syncthing-a", 1)
	f.rows[0].Status = "running"
	f.selected.Revision = f.rows[0].Snapshot()
	f.approved = f.selected
	p, err := f.plan(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	i := f.selected.Instance
	n, err := p.candidate.PlanManagedIngress(i, p.data)
	if err != nil {
		t.Fatal(err)
	}
	other := i
	other.Generation[0]++
	if _, err := p.candidate.PlanManagedIngress(other, p.data); err == nil {
		t.Fatal("reused areas across starts")
	}
	m := g.Member{Instance: i, Service: "syncthing"}
	areas := f.sample(g.ExecutionRunning)
	live := map[g.Member]g.ServiceObservation{m: areas[m].State}
	site := g.LocalHTTPS{Instance: i, Enabled: true, DedicatedListener: true, CertificateVerified: true, IsolationVerified: true, PlacementVerified: true, AdminEnrolled: true, LAN: netip.MustParsePrefix("192.168.8.0/24"), Listener: netip.MustParseAddr("192.168.8.2")}
	tls := g.DirectTLS{Local: netip.AddrPortFrom(site.Listener, 443), Peer: netip.MustParseAddr("192.168.8.3"), HandshakeComplete: true, SNI: n.Hostname(), Host: n.Hostname()}
	for _, tc := range []struct {
		name   string
		change func(*g.LocalHTTPS, *g.DirectTLS)
	}{
		{"untrusted", nil},
		{"no consent", func(s *g.LocalHTTPS, _ *g.DirectTLS) { s.Enabled = false }},
		{"wrong generation", func(s *g.LocalHTTPS, _ *g.DirectTLS) { s.Instance = other }},
		{"unenrolled", func(s *g.LocalHTTPS, _ *g.DirectTLS) { s.AdminEnrolled = false }},
		{"unverified certificate", func(s *g.LocalHTTPS, _ *g.DirectTLS) { s.CertificateVerified = false }},
		{"no handshake", func(_ *g.LocalHTTPS, c *g.DirectTLS) { c.HandshakeComplete = false }},
		{"outside LAN", func(_ *g.LocalHTTPS, c *g.DirectTLS) { c.Peer = netip.MustParseAddr("192.0.2.1") }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			s, c := site, tls
			if tc.change != nil {
				tc.change(&s, &c)
			}
			reached := false
			route, err := n.ReviewManagedHTTPS(s, c, live, areas, f.roots, f.rows, p.retained, func(registry.Application) error { reached = true; return errors.New("no trusted publisher") })
			if err == nil || route != (g.LocalRoute{}) || reached != (tc.change == nil) {
				t.Fatalf("unexpected boundary: publisher reached=%t, error=%v", reached, err)
			}
		})
	}
	x := AppExchange{Target: g.LocalRoute{Frontend: m, Port: 8384}, TLS: tls, Origin: "https://" + tls.Host, Root: "/", Method: "POST", HeaderNames: []string{"Origin"}}
	if !x.supported(tls.Host) {
		t.Fatal("missing generic exchange control")
	}
	x.Root = "/rest/noauth/health"
	x.Method = "GET"
	if x.supported(tls.Host) {
		t.Fatal("health accepted as login")
	}
	if p.Preview(t.Context()).Layout != ReviewBlocked {
		t.Fatal("logical plan claimed layout")
	}
	f.revoked = true
	if p.current(t.Context()) || p.Preview(t.Context()).Review.Package == ReviewCandidate {
		t.Fatal("revoked proposal still current")
	}
}

type guiFixture struct {
	*syncFixture
	live           []registry.Application
	scope          SyncthingGUIScope
	sample         SyncthingLayoutSample
	admin, consent bool
	reads          int
	change         func(*guiFixture)
}

func (f *guiFixture) CurrentGUI(context.Context) (SyncthingGUIScope, SyncthingLayoutSample, []registry.Application, bool, bool) {
	f.reads++
	if f.reads == 3 && f.change != nil {
		f.change(f)
	}
	return f.scope, f.sample, f.live, f.admin, f.consent && !f.revoked
}

func TestSyncthingGUIReview(t *testing.T) {
	type scenario struct {
		*guiFixture
		now time.Time
		x   SyncthingGUIObservation
	}
	for name, change := range map[string]func(*scenario){
		"caller revoked":      func(s *scenario) { s.rows[0].PublisherRevoked = true },
		"live revoked":        func(s *scenario) { s.live[0].PublisherRevoked = true },
		"both revoked":        func(s *scenario) { s.rows[0].PublisherRevoked = true; s.live[0].PublisherRevoked = true },
		"caller extra grant":  func(s *scenario) { s.rows[0].Grants = append(s.rows[0].Grants, "storage.shared.read") },
		"caller foreign path": func(s *scenario) { s.rows[0].DataPath = s.roots.AppData + "/other" },

		"empty status":   func(s *scenario) { s.live[0].Status = "" },
		"stopped":        func(s *scenario) { s.live[0].Status = "stopped" },
		"unknown":        func(s *scenario) { s.live[0].Status = "unknown" },
		"passed stopped": func(s *scenario) { s.rows[0].Status = "stopped" },
		"missing":        func(s *scenario) { s.live = nil },
		"duplicate":      func(s *scenario) { s.live = append(s.live, s.live[0]) },
		"late duplicate": func(s *scenario) { s.change = func(f *guiFixture) { f.live = append(f.live, f.live[0]) } },
		"late extra grant": func(s *scenario) {
			s.change = func(f *guiFixture) { f.live[0].Grants = append(f.live[0].Grants, "storage.shared.read") }
		},
		"late foreign path": func(s *scenario) { s.change = func(f *guiFixture) { f.live[0].DataPath = f.roots.AppData + "/other" } },
		"late overlap": func(s *scenario) {
			s.change = func(f *guiFixture) {
				other := f.live[0]
				other.Manifest.Metadata.ID = "other"
				f.live = append(f.live, other)
			}
		},
		"late publisher": func(s *scenario) { s.change = func(f *guiFixture) { f.live[0].PublisherRevoked = true } },
		"late nested change": func(s *scenario) {
			s.live[0].EffectivePermissions = []string{"storage.app-data"}
			s.change = func(f *guiFixture) { f.live[0].EffectivePermissions[0] = "other" }
		},
		"late stop":             func(s *scenario) { s.change = func(f *guiFixture) { f.live[0].Status = "stopped" } },
		"late revision":         func(s *scenario) { s.change = func(f *guiFixture) { f.live[0].UpdatedAt = s.now } },
		"late grant withdrawal": func(s *scenario) { s.change = func(f *guiFixture) { f.live[0].Grants = nil } },

		"control":             nil,
		"ordinary":            func(s *scenario) { s.admin = false },
		"no consent":          func(s *scenario) { s.consent = false },
		"foreign instance":    func(s *scenario) { s.scope.Selection.Instance.Generation[0]++; s.x.Scope = s.scope },
		"wrong image":         func(s *scenario) { s.scope.Selection.Image = "other"; s.x.Scope = s.scope },
		"service":             func(s *scenario) { s.scope.LAN.Target.Frontend.Service = "other"; s.x.Scope = s.scope },
		"peer port":           func(s *scenario) { s.scope.LAN.Target.Port = 22000; s.x.Scope = s.scope },
		"recreate":            func(s *scenario) { s.x.Scope.Start = NetworkID{new(byte)} },
		"stale":               func(s *scenario) { s.x.Observed = s.now.Add(-time.Second) },
		"future":              func(s *scenario) { s.x.Observed = s.now.Add(time.Second) },
		"expired observation": func(s *scenario) { s.x.Deadline = s.now },
		"expired consent":     func(s *scenario) { s.scope.Deadline = s.now; s.x.Scope = s.scope },
		"root":                func(s *scenario) { s.sample.EntrypointUser = EntrypointRoot },
		"bootstrap":           func(s *scenario) { s.sample.ConfigPresent = false },
		"first setup":         func(s *scenario) { s.x.EnrolledBeforeSetup = false },
		"health only":         func(s *scenario) { s.x.OrdinaryLoginVerified = false },
		"origin":              func(s *scenario) { s.x.LANConnection.Host = "other.home.arpa" },
		"outside subnet":      func(s *scenario) { s.x.LANConnection.Peer = netip.MustParseAddr("192.0.2.1") },
		"late role":           func(s *scenario) { s.change = func(f *guiFixture) { f.admin = false } },
		"private":             func(s *scenario) { s.x.PrivateServiceOnly = false },
		"LAN TLS":             func(s *scenario) { s.x.LANTLSVerified = false },
		"GUI TLS":             func(s *scenario) { s.x.UpstreamTLSVerified = false },
		"SSO":                 func(s *scenario) { s.x.NoSSO = false },
		"URL":                 func(s *scenario) { s.x.CredentialFreeURL = false },
		"public":              func(s *scenario) { s.x.PublicRoutesDisabled = false },
		"host":                func(s *scenario) { s.x.HostNetworkDisabled = false },
		"discovery":           func(s *scenario) { s.x.DiscoveryDisabled = false },
		"relay":               func(s *scenario) { s.x.RelayDisabled = false },
		"NAT":                 func(s *scenario) { s.x.NATDisabled = false },
		"peers":               func(s *scenario) { s.x.PeersDisabled = false },
		"revoked":             func(s *scenario) { s.change = func(f *guiFixture) { f.consent = false } },
		"session":             func(s *scenario) { s.change = func(f *guiFixture) { f.scope.Session[0]++ } },
		"rotation":            func(s *scenario) { s.change = func(f *guiFixture) { f.scope.Generation[0]++ } },
		"late layout":         func(s *scenario) { s.change = func(f *guiFixture) { f.sample.Volumes[0].Target = "/other" } },
		"late expiry":         func(s *scenario) { s.change = func(f *guiFixture) { s.now = f.scope.Deadline } },
	} {
		t.Run(name, func(t *testing.T) {
			f := syncApp(t, "syncthing-a", 1)
			f.rows[0].Status = "running"
			now := time.Unix(800, 0)
			a := &guiFixture{syncFixture: f, live: append([]registry.Application(nil), f.rows...), sample: f.layout(g.ExecutionRunning), admin: true, consent: true}
			a.scope = SyncthingGUIScope{Selection: f.selected,
				Start: NetworkID{new(byte)}, Session: [16]byte{1}, Generation: [16]byte{2},
				Since:    now.Add(-time.Minute),
				Deadline: now.Add(time.Minute),
				LAN: LANSelection{Revision: f.selected.Revision,
					LAN: netip.MustParsePrefix("192.168.8.0/24"), Listener: netip.MustParseAddr("192.168.8.2"),
					Target: g.LocalRoute{Frontend: a.sample.Member, Port: 8384}},
			}
			s := scenario{a, now, SyncthingGUIObservation{Scope: a.scope, Observed: now, Deadline: now.Add(time.Hour),
				PrivateServiceOnly: true, HostNetworkDisabled: true, PublicRoutesDisabled: true,
				PeersDisabled: true, DiscoveryDisabled: true, RelayDisabled: true, NATDisabled: true,
				LANTLSVerified: true, UpstreamTLSVerified: true,
				EnrolledBeforeSetup: true, OrdinaryLoginVerified: true, NoSSO: true, CredentialFreeURL: true,
			}}
			ctx := t.Context()
			p, err := PlanSyncthing(ctx, f.raw, f.selected, a, f.areas, f.roots, f.rows)
			if err != nil {
				t.Fatal(err)
			}
			const host = "app-01000000000000000000000000000000.home.arpa"
			s.x.LANConnection = g.DirectTLS{Local: netip.AddrPortFrom(a.scope.LAN.Listener, 443), Peer: netip.MustParseAddr("192.168.8.3"), HandshakeComplete: true, SNI: host, Host: host}
			clock := func() time.Time { return s.now }
			observe := func(context.Context) SyncthingGUIObservation {
				switch name {
				case "caller revoked", "live revoked", "both revoked", "caller extra grant", "caller foreign path",
					"empty status", "stopped", "unknown", "passed stopped", "missing", "duplicate":
					t.Fatal("observed despite invalid registry")
				}
				return s.x
			}
			want := ReviewBlocked
			if change != nil {
				change(&s)
			} else {
				want = ReviewExchangeMatch
				plain, err := f.plan(ctx)
				if err != nil || plain.ReviewGUI(ctx, f.roots, f.rows, clock, observe) != ReviewBlocked {
					t.Fatal("unscoped authority accepted")
				}
				if data, err := json.Marshal(s.x); err != nil || string(data) != "{}" {
					t.Fatal("observation disclosed")
				}
			}
			if got := p.ReviewGUI(ctx, f.roots, f.rows, clock, observe); got != want {
				t.Fatalf("got %s want %s", got, want)
			}
			if s.change != nil && a.reads != 3 {
				t.Fatal("expected exactly three authority reads")
			}
			if name == "late stop" && (a.reads != 3 || a.live[0].Snapshot() != f.selected.Revision || f.rows[0].Status != "running") {
				t.Fatal("expected a live stop with unchanged revision and stale caller rows")
			}
			if v := p.Preview(ctx); v.Layout != ReviewBlocked || v.PeerPolicy != ReviewBlocked || v.Review.Production != ReviewBlocked || v.Review.Registration != ReviewUnknown || v.Review.Start != ReviewUnknown {
				t.Fatal("admission changed")
			}
		})
	}
}
