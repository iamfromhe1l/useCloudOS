package apppackage_test

import (
	"context"
	"fmt"
	"net/netip"
	"testing"

	r "usecloudos/backend/internal/appmanager/groupreview"
	g "usecloudos/backend/internal/manifest/groupcandidate"
)

func readyForIngress(t *testing.T) (*pair, r.LANSelection) {
	t.Helper()
	f := managedPair(t)
	ctx := t.Context()
	if !f.deliver(t, true) {
		t.Fatal("delivery")
	}
	for _, m := range []g.Member{f.db, f.web} {
		if f.Advance(ctx, f.input) != (g.Step{Action: "start", Service: m.Service}) {
			t.Fatal("start")
		}
		f.state(m, g.ServiceObservation{Execution: g.ExecutionRunning, Health: g.HealthReady})
	}
	f.row.Status = "running"
	if err := f.manager.Repository.Save(ctx, f.row); err != nil {
		t.Fatal(err)
	}
	return f, r.LANSelection{Revision: f.spec.Revision, LAN: netip.MustParsePrefix("192.168.1.0/24"), Listener: netip.MustParseAddr("192.168.1.2"), Target: g.LocalRoute{Frontend: f.web, Port: 8080}}
}

func managedExchange(t *testing.T) (*pair, r.ManagedIngress, r.NetworkObservation, r.AppExchange, r.AppExchange) {
	t.Helper()
	ctx := t.Context()
	f, scope := readyForIngress(t)
	if _, ok := f.FinishManagedIngress(ctx, r.LANSelection{}, f.input.Sample); ok {
		t.Fatal("default enabled")
	}
	wrong := scope
	wrong.Target.Frontend = f.db
	if _, ok := f.FinishManagedIngress(ctx, wrong, f.input.Sample); ok {
		t.Fatal("dependency")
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
	return f, p, v, login, ws
}

func TestManagedIngress(t *testing.T) {
	ctx := t.Context()
	f, p, v, login, ws := managedExchange(t)
	scope := v.Selection
	sample := func(context.Context) (r.NetworkObservation, error) { return v, nil }
	for _, x := range []r.AppExchange{login, ws} {
		if p.ReviewExchange(ctx, x, sample) != r.OfflineMatch {
			t.Fatal("expected offline match")
		}
	}
	if f.Status(ctx, r.Inspection{Sample: sample}).State != "unknown" {
		t.Fatal("LAN sample leaked into private lifecycle")
	}
	for name, change := range map[string]func(*r.AppExchange, *r.NetworkObservation){
		"same digest other app": func(x *r.AppExchange, v *r.NetworkObservation) { v.Inspection.Current.App = "other" },
		"generation":            func(x *r.AppExchange, v *r.NetworkObservation) { v.Inspection.Current.Generation[1]++ },
		"recipient":             func(x *r.AppExchange, v *r.NetworkObservation) { x.Session.Recipient = f.db },
		"dependency":            func(x *r.AppExchange, v *r.NetworkObservation) { x.Target.Frontend = f.db },
		"origin":                func(x *r.AppExchange, v *r.NetworkObservation) { x.Origin = v.CoreOrigin },
		"path":                  func(x *r.AppExchange, v *r.NetworkObservation) { x.Root = "/other" },
		"forwarded":             func(x *r.AppExchange, v *r.NetworkObservation) { x.HeaderNames[0] = "Forwarded" },
		"selection":             func(x *r.AppExchange, v *r.NetworkObservation) { v.Selection.Revision = "old" },
		"site":                  func(x *r.AppExchange, v *r.NetworkObservation) { v.Site.Listener = netip.MustParseAddr("192.168.1.3") },
		"public":                func(x *r.AppExchange, v *r.NetworkObservation) { x.TLS.Peer = netip.MustParseAddr("203.0.113.1") },
		"isolation":             func(x *r.AppExchange, v *r.NetworkObservation) { v.Isolated = false },
		"stale":                 func(x *r.AppExchange, v *r.NetworkObservation) { v.Expires = f.clock() },
		"network":               func(x *r.AppExchange, v *r.NetworkObservation) { v.Network = r.NetworkID{} },
		"nested":                func(x *r.AppExchange, v *r.NetworkObservation) { v.Inspection.Sample = sample },
		"missing areas":         func(x *r.AppExchange, v *r.NetworkObservation) { v.Inspection.ServiceData = nil },
	} {
		t.Run(name, func(t *testing.T) {
			x, view := ws, v
			x.HeaderNames = append([]string(nil), ws.HeaderNames...)
			change(&x, &view)
			if p.ReviewExchange(ctx, x, func(context.Context) (r.NetworkObservation, error) { return view, nil }) == r.OfflineMatch {
				t.Fatal("unexpected match")
			}
		})
	}
	m := v.Inspection.Members[f.db]
	changed := m
	changed.ContainerID = "replacement"
	v.Inspection.Members[f.db] = changed
	if p.ReviewExchange(ctx, ws, sample) == r.OfflineMatch {
		t.Fatal("replaced workload")
	}
	v.Inspection.Members[f.db] = m
	d := v.Inspection.ServiceData[f.web]
	old := d
	d.Attached = nil
	v.Inspection.ServiceData[f.web] = d
	if p.ReviewExchange(ctx, ws, sample) == r.OfflineMatch {
		t.Fatal("missing attachment")
	}
	v.Inspection.ServiceData[f.web] = old
	if p.ReviewExchange(ctx, ws, sample) != r.OfflineMatch {
		t.Fatal("control")
	}
	p.RevokeLAN()
	if p.ReviewExchange(ctx, login, sample) != r.Disabled {
		t.Fatal("revoked")
	}
	if _, ok := f.FinishManagedIngress(ctx, scope, f.input.Sample); ok {
		t.Fatal("replayed consent")
	}
}

func TestManagedIngressWithdrawal(t *testing.T) {
	for _, reason := range []string{"stop", "secret", "publisher", "revision", "grant", "registration"} {
		t.Run(reason, func(t *testing.T) {
			ctx := t.Context()
			f, p, v, _, ws := managedExchange(t)
			sample := func(context.Context) (r.NetworkObservation, error) { return v, nil }
			if p.ReviewExchange(ctx, ws, sample) != r.OfflineMatch {
				t.Fatal("control")
			}
			switch reason {
			case "stop":
				if _, err := f.StopManaged(); err != nil {
					t.Fatal(err)
				}
			case "secret":
				if !f.session.Stop() {
					t.Fatal("session")
				}
			case "publisher":
				f.manager.KeyAllowed = func(context.Context, string) bool { return false }
			case "revision":
				f.row.UpdatedAt = f.clock()
			case "grant":
				f.row.Grants = nil
			case "registration":
				f.row.Status = "stopped"
			}
			if err := f.manager.Repository.Save(ctx, f.row); err != nil {
				t.Fatal(err)
			}
			if p.ReviewExchange(ctx, ws, sample) == r.OfflineMatch {
				t.Fatal("stale session")
			}
		})
	}
}

func TestManagedIngressMissingDelivery(t *testing.T) {
	f := managedPair(t)
	for _, m := range []g.Member{f.web, f.db} {
		f.state(m, g.ServiceObservation{Execution: g.ExecutionRunning, Health: g.HealthReady})
	}
	scope := r.LANSelection{Revision: f.spec.Revision, LAN: netip.MustParsePrefix("192.168.1.0/24"), Listener: netip.MustParseAddr("192.168.1.2"), Target: g.LocalRoute{Frontend: f.web, Port: 8080}}
	if _, ok := f.FinishManagedIngress(t.Context(), scope, f.input.Sample); ok {
		t.Fatal("missing required delivery")
	}
}

func TestManagedLANBeforeCompletion(t *testing.T) {
	for _, tc := range []struct{ name, prefix, listener string }{
		{"public", "203.0.113.0/24", "203.0.113.2"},
		{"IPv6", "fd00::/64", "fd00::2"},
		{"noncanonical", "192.168.1.2/24", "192.168.1.2"},
		{"broadcast", "192.168.1.0/24", "192.168.1.255"},
		{"network", "192.168.1.0/24", "192.168.1.0"},
		{"outside", "192.168.1.0/24", "192.168.2.2"},
		{"point-to-point", "10.0.0.0/31", "10.0.0.1"},
		{"single", "10.0.0.1/32", "10.0.0.1"},
		{"crosses private range", "10.0.0.0/7", "10.0.0.1"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f, valid := readyForIngress(t)
			invalid := valid
			invalid.LAN = netip.MustParsePrefix(tc.prefix)
			invalid.Listener = netip.MustParseAddr(tc.listener)
			called := false
			if _, ok := f.FinishManagedIngress(t.Context(), invalid, func(ctx context.Context) (r.NetworkObservation, error) {
				called = true
				return f.input.Sample(ctx)
			}); ok || called {
				t.Error("invalid LAN reached terminal review")
			}
			if _, ok := f.FinishManagedIngress(t.Context(), valid, f.input.Sample); !ok {
				t.Error("valid confirmation lost after rejection")
			}
		})
	}
}
