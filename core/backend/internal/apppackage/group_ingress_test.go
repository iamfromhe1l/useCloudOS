package apppackage_test

import (
	"context"
	"crypto/tls"
	"errors"
	"net"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"reflect"
	"testing"
	"time"

	"usecloudos/backend/internal/appmanager"
	r "usecloudos/backend/internal/appmanager/groupreview"
	g "usecloudos/backend/internal/manifest/groupcandidate"
	"usecloudos/backend/internal/registry"
)

// Receives the running signed fixture from TestImmichPrivateNetworkLifecycle.
// A client request cannot supply the site, peer, registry revision or owner choice.
func checkIngress(t *testing.T, plan *r.Ingress, m *appmanager.Manager, f *groupRuntime, site g.LocalHTTPS, host string, action func(string, int)) {
	ctx := t.Context()
	read := func() registry.Application {
		t.Helper()
		row, err := m.Repository.Get(ctx, site.Instance.App)
		if err != nil {
			t.Fatal(err)
		}
		return row
	}
	row := read()
	member := g.Member{Instance: site.Instance, Service: "immich-server"}
	target := g.LocalRoute{Frontend: member, Port: 2283}
	choice := r.LANSelection{Revision: row.Snapshot(), LAN: site.LAN, Listener: site.Listener, Target: target}
	now := row.UpdatedAt.Add(time.Second)
	clock := func() time.Time { return now }
	sample := func() r.LANObservation {
		return r.LANObservation{Site: site, Selection: choice, Inspection: f.inspect(), CoreOrigin: "https://cloud.home.arpa", Captured: now, Expires: now.Add(time.Second)}
	}
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.RemoteAddr = "192.168.1.7:51820"
	req.Host = host
	req.TLS = &tls.ConnectionState{ServerName: host, HandshakeComplete: true}
	req = req.WithContext(context.WithValue(ctx, http.LocalAddrContextKey, &net.TCPAddr{IP: site.Listener.AsSlice(), Port: 443}))
	calls := 0
	observe := func(context.Context) (r.LANObservation, error) { calls++; return sample(), nil }
	expect := func(want r.Finding) {
		t.Helper()
		if got := plan.Review(req, clock, observe); got != want {
			t.Fatalf("got %s want %s", got, want)
		}
	}
	before := f.calls
	site.Enabled = false
	expect(r.Disabled)
	site.Enabled = true
	expect(r.OfflineMatch)
	req.Method = http.MethodHead
	expect(r.OfflineMatch)
	req.Header.Set("Cookie", "synthetic")
	expect(r.Unsupported)
	req.Header.Del("Cookie")
	if calls != 3 || f.calls != before || !reflect.DeepEqual(row, read()) {
		t.Fatal("unexpected lookup, runtime call or write")
	}
	req.RemoteAddr = "192.168.2.9:45678"
	expect(r.Unverified)
	req.RemoteAddr = "192.168.1.7:51820"
	for name, change := range map[string]func(*r.LANObservation){
		"no choice":              func(v *r.LANObservation) { v.Selection = r.LANSelection{} },
		"old revision":           func(v *r.LANObservation) { v.Selection.Revision = "old" },
		"different generation":   func(v *r.LANObservation) { v.Selection.Target.Frontend.Instance.Generation[0]++ },
		"app alias":              func(v *r.LANObservation) { v.Site.Instance.App = "other" },
		"moved listener":         func(v *r.LANObservation) { v.Selection.Listener = netip.MustParseAddr("192.168.1.4") },
		"wider prefix":           func(v *r.LANObservation) { v.Site.LAN = netip.MustParsePrefix("192.168.0.0/16") },
		"wrong port":             func(v *r.LANObservation) { v.Selection.Target.Port = 5432 },
		"dependency":             func(v *r.LANObservation) { v.Selection.Target.Frontend.Service = "database" },
		"Core collision":         func(v *r.LANObservation) { v.CoreOrigin = "https://" + host },
		"no enrolled admin":      func(v *r.LANObservation) { v.Site.AdminEnrolled = false },
		"unverified isolation":   func(v *r.LANObservation) { v.Site.IsolationVerified = false },
		"unverified certificate": func(v *r.LANObservation) { v.Site.CertificateVerified = false },
		"stale":                  func(v *r.LANObservation) { v.Captured = now.Add(-time.Nanosecond) },
		"future":                 func(v *r.LANObservation) { v.Captured = now.Add(time.Nanosecond) },
		"expired":                func(v *r.LANObservation) { v.Expires = now },
		"other inspection":       func(v *r.LANObservation) { v.Inspection.Current.Generation[0]++ },
		"wrong root":             func(v *r.LANObservation) { v.Inspection.Roots.AppData = "/other" },
		"unhealthy": func(v *r.LANObservation) {
			s := v.Inspection.Members[member]
			s.Health = g.HealthUnhealthy
			v.Inspection.Members[member] = s
		},
		"image": func(v *r.LANObservation) {
			s := v.Inspection.Members[member]
			s.Image = "other"
			v.Inspection.Members[member] = s
		},
		"bridge": func(v *r.LANObservation) {
			s := v.Inspection.Members[member]
			s.NetworkMode = "bridge"
			v.Inspection.Members[member] = s
		},
		"sibling volume": func(v *r.LANObservation) { v.Inspection.Members[member].Volumes[0].Owner.Service = "database" },
	} {
		t.Run(name, func(t *testing.T) {
			got := plan.Review(req, clock, func(context.Context) (r.LANObservation, error) { v := sample(); change(&v); return v, nil })
			if got == r.OfflineMatch {
				t.Fatal("unexpected match")
			}
		})
	}
	revoked := m.KeyAllowed
	m.KeyAllowed = func(context.Context, string) bool { return false }
	expect(r.Unverified)
	m.KeyAllowed = revoked
	resolve := m.ResolveTrust
	m.ResolveTrust = nil
	expect(r.Unverified)
	m.ResolveTrust = resolve
	expect(r.OfflineMatch)
	if plan.Review(req, clock, func(context.Context) (r.LANObservation, error) { return sample(), errors.New("unavailable") }) != r.Unverified {
		t.Fatal("failed observation reused")
	}
	canceled, cancel := context.WithCancel(ctx)
	cancel()
	if plan.Review(req.WithContext(canceled), clock, observe) != r.Unverified {
		t.Fatal("cancelled")
	}
	delayed := 0
	if plan.Review(req, func() time.Time {
		delayed++
		if delayed == 3 {
			return now.Add(time.Second)
		}
		return now
	}, observe) != r.Stale {
		t.Fatal("expired during trust check")
	}
	save := func(a registry.Application) {
		if err := m.Repository.Save(ctx, a); err != nil {
			t.Fatal(err)
		}
	}
	changed := row
	changed.Grants = nil
	save(changed)
	expect(r.Unverified)
	save(row)
	expect(r.OfflineMatch)
	action("stop", 204)
	expect(r.Unverified)
	action("start", 204)
	now = read().UpdatedAt.Add(time.Second)
	// Healthy again, but a prior selection cannot silently follow a new revision.
	expect(r.Stale)
	choice.Revision = read().Snapshot()
	expect(r.OfflineMatch)
}
