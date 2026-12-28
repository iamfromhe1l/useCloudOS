package apppackage_test

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"path/filepath"
	"testing"

	"usecloudos/backend/internal/appmanager"
	"usecloudos/backend/internal/appmanager/groupreview"
	"usecloudos/backend/internal/apppackage"
	"usecloudos/backend/internal/auth"
	"usecloudos/backend/internal/database"
	"usecloudos/backend/internal/events"
	g "usecloudos/backend/internal/manifest/groupcandidate"
	"usecloudos/backend/internal/platform"
	"usecloudos/backend/internal/registry"
	"usecloudos/backend/internal/registrytest"
)

// Core HTTP actions are real in-process calls. The platform evidence below
// is synthetic. No test listener, DNS, certificate, socket or mount exists.
func TestImmichPrivateNetworkLifecycle(t *testing.T) {
	release := apppackage.ReviewedImmichFixture(t)
	c, digest, signature := release.Candidate, release.Digest, release.Signature
	i := g.Instance{App: c.Metadata.ID, Version: c.Metadata.Version, Digest: digest, Generation: [16]byte{1}}
	owners := g.DataOwners{Media: "immich-server", Postgres: "database", ModelCache: "immich-machine-learning"}
	services := g.PrivateServices{Queue: "redis", QueuePort: 6379, DatabasePort: 5432, ModelPort: 3003}
	network, err := c.PlanNetwork(i, owners, services)
	if err != nil {
		t.Fatal(err)
	}
	other := i
	other.Generation[0]++
	sibling, err := c.PlanNetwork(other, owners, services)
	if err != nil || sibling.Hostname() == network.Hostname() {
		t.Fatal("shared instance origin")
	}
	plan, err := c.Plan()
	if err != nil {
		t.Fatal(err)
	}
	expected := map[string]uint16{"redis": 6379, "database": 5432, "immich-machine-learning": 3003}
	members := append([]string{"foreign", "family"}, plan.Start...)
	for _, src := range members {
		for _, dst := range members {
			for _, port := range []uint16{0, 443, 2283, 6379, 5432, 3003} {
				a, b := g.Member{Instance: i, Service: src}, g.Member{Instance: i, Service: dst}
				want := src == "immich-server" && port != 0 && expected[dst] == port
				if network.AllowsTCP(a, b, port) != want {
					t.Fatalf("%s -> %s:%d", src, dst, port)
				}
				b.Instance = other
				if network.AllowsTCP(a, b, port) || sibling.AllowsTCP(a, b, port) {
					t.Fatal("cross-instance connection")
				}
			}
		}
	}
	ctx := t.Context()
	repo := registrytest.New()
	root := t.TempDir()
	roots := g.DataRoots{AppData: filepath.Join(root, "apps"), Shared: filepath.Join(root, "shared"), FamilyVerifiedDisabled: true, Local: true}
	row := registry.Application{Digest: digest, DataPath: filepath.Join(roots.AppData, i.App), Status: "stopped", Grants: []string{"storage.app-data"}}
	row.Manifest.Metadata = c.Metadata
	row.Manifest.Runtime.Type = c.Runtime.Type
	row.Manifest.Permissions = c.Permissions
	row.Trust = "verified"
	row.PublisherKey = signature.KeyID
	row.PublisherName = signature.PublisherName
	row.ContentDigest = signature.Digest
	if err := repo.Save(ctx, row); err != nil {
		t.Fatal(err)
	}
	data, err := c.PlanData(owners)
	if err != nil {
		t.Fatal(err)
	}
	retained, err := data.CheckPlacement(roots, []registry.Application{row})
	if err != nil {
		t.Fatal(err)
	}
	runtime := &groupRuntime{candidate: c, id: i.App, version: i.Version, digest: digest, plan: plan, observed: map[string]g.ServiceObservation{}}
	for _, id := range plan.Start {
		runtime.observed[id] = g.ServiceObservation{Execution: g.ExecutionStopped}
	}
	manager := &appmanager.Manager{Repository: repo, Runtime: runtime, Bus: events.New(), DataRoot: roots.AppData}
	// Inject only the two Manager dependencies that Core wires to Database.
	// KeyAllowed can return true for an unknown key. It cannot confer trust.
	allowed := true
	manager.KeyAllowed = func(_ context.Context, key string) bool { return key == signature.KeyID && allowed }
	state := "verified"
	resolve := func(_ context.Context, p *apppackage.Package) error {
		if p.Trust != "" || p.Digest != digest || p.Signature == nil || *p.Signature != signature {
			t.Fatal("stale trust or wrong verified identity")
		}
		if state == "revoked" || state == "unavailable" {
			return errors.New(state)
		}
		p.Trust = state
		return nil
	}
	manager.ResolveTrust = resolve
	publisher := groupreview.Publisher(ctx, manager, digest, signature)
	runtime.review = func(intent g.Intent) *groupreview.Lifecycle {
		l, err := groupreview.Begin(manager, release.Evidence, i, owners, retained, intent)
		if err != nil {
			t.Fatal(err)
		}
		return l
	}
	runtime.inspect = func() groupreview.Inspection {
		view := groupreview.Inspection{Current: i, Roots: roots, Members: map[g.Member]groupreview.MemberState{}}
		for _, service := range c.Runtime.Group.Services {
			m := g.Member{Instance: i, Service: service.ID}
			s := groupreview.MemberState{
				ServiceObservation: runtime.observed[service.ID], ContainerID: "fixture-" + service.ID,
				Image: service.Image, NetworkMode: "none", RestartPolicy: "no", Volumes: []groupreview.Volume{},
			}
			if target, ok := data.Target(service.ID); ok {
				s.Volumes = append(s.Volumes, groupreview.Volume{Owner: m, Target: target})
			}
			view.Members[m] = s
		}
		return view
	}
	t.Run("review before every step", func(t *testing.T) {
		checkLifecycle(t, runtime, manager, row)
	})
	api := platform.HTTP{Manager: manager, Database: &database.Database{}, Auth: auth.Auth{Development: true}}
	handler := api.Bind(http.NotFoundHandler())
	action := func(name string, want int) {
		t.Helper()
		req := httptest.NewRequest("POST", "http://localhost/api/v1/apps/"+i.App+"/"+name, nil)
		req.RemoteAddr = "127.0.0.1:1234"
		req.Header.Set("Origin", "http://localhost")
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, req)
		if w.Code != want {
			t.Fatalf("%s: %d %s", name, w.Code, w.Body.String())
		}
	}
	host := network.Hostname()
	site := g.LocalHTTPS{Instance: i, AdminEnrolled: true, DedicatedListener: true, CertificateVerified: true, IsolationVerified: true, PlacementVerified: true, LAN: netip.MustParsePrefix("192.168.1.0/24"), Listener: netip.MustParseAddr("192.168.1.2")}
	conn := g.DirectTLS{Peer: netip.MustParseAddr("192.168.1.7"), Local: netip.AddrPortFrom(site.Listener, 443), HandshakeComplete: true, SNI: host, Host: host}
	observedInstance := i
	check := func(t *testing.T, want bool) {
		t.Helper()
		rows, err := manager.Repository.List(ctx)
		if err != nil {
			t.Fatal(err)
		}
		live := map[g.Member]g.ServiceObservation{}
		for id, obs := range runtime.observed {
			live[g.Member{Instance: observedInstance, Service: id}] = obs
		}
		route, err := network.ReviewHTTPS(site, conn, live, roots, rows, retained, publisher)
		if want {
			if err != nil || route.Frontend.Instance != i || route.Frontend.Service != "immich-server" || route.Port != 2283 {
				t.Fatalf("unexpected route %+v %v", route, err)
			}
		} else if err == nil || route != (g.LocalRoute{}) {
			t.Fatal("unverified route")
		}
	}
	// Withdraw trust after the first dependency, before the next proposal.
	originalInspect := runtime.inspect
	runtime.inspect = func() groupreview.Inspection {
		if len(runtime.steps) > 0 {
			allowed = false
		}
		return originalInspect()
	}
	action("start", 503)
	if len(runtime.steps) != 1 || runtime.steps[0] != "start "+plan.Start[0] {
		t.Fatal(runtime.steps)
	}
	check(t, false)
	runtime.inspect = originalInspect
	action("stop", 204)
	if len(runtime.steps) != 2 || runtime.steps[1] != "stop "+plan.Start[0] {
		t.Fatal(runtime.steps)
	}
	allowed = true
	action("start", 204)
	check(t, false)
	site.Enabled = true
	check(t, true)
	t.Run("anonymous LAN origin review", func(t *testing.T) {
		ingress, err := groupreview.PlanIngress(manager, release.Evidence, i, owners, retained, services)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := groupreview.PlanIngress(manager, apppackage.GroupEvidence{}, i, owners, retained, services); err == nil {
			t.Fatal("missing archive")
		}
		other := i
		other.Digest = "changed"
		if _, err := groupreview.PlanIngress(manager, release.Evidence, other, owners, retained, services); err == nil {
			t.Fatal("different digest")
		}
		checkIngress(t, ingress, manager, runtime, site, host, action)
	})
	t.Run("fresh publisher trust required on each review", func(t *testing.T) {
		// Keep registry, digest, grants, LAN and readiness unchanged throughout.
		check(t, true)
		state = "revoked"
		check(t, false)
		for _, state = range []string{"", "signed", "unknown", "unavailable"} {
			check(t, false)
		}
		state = "verified"
		allowed = false
		check(t, false)
		allowed = true
		manager.ResolveTrust = nil
		check(t, false)
		manager.ResolveTrust = resolve
		keyAllowed := manager.KeyAllowed
		manager.KeyAllowed = nil
		check(t, false)
		manager.KeyAllowed = keyAllowed
		saved := publisher
		canceled, cancel := context.WithCancel(ctx)
		cancel()
		publisher = groupreview.Publisher(canceled, manager, digest, signature)
		check(t, false)
		publisher = groupreview.Publisher(ctx, manager, "other", signature)
		check(t, false)
		publisher = groupreview.Publisher(ctx, manager, digest, apppackage.Signature{})
		check(t, false)
		publisher = nil
		check(t, false)
		publisher = saved
		check(t, true)
	})
	observedInstance = other
	check(t, false)
	observedInstance = i
	for name, change := range map[string]func(){
		"unclaimed admin":       func() { site.AdminEnrolled = false },
		"wrong generation":      func() { site.Instance = other },
		"missing isolation":     func() { site.IsolationVerified = false },
		"unverified ownership":  func() { site.PlacementVerified = false },
		"shared listener":       func() { site.DedicatedListener = false },
		"untrusted certificate": func() { site.CertificateVerified = false },
		"plaintext":             func() { conn.HandshakeComplete = false },
		"different interface":   func() { conn.Local = netip.MustParseAddrPort("192.168.1.3:443") },
		"wrong port":            func() { conn.Local = netip.MustParseAddrPort("192.168.1.2:8443") },
		"foreign SNI":           func() { conn.SNI = sibling.Hostname() },
		"foreign Host":          func() { conn.Host = sibling.Hostname() },
		"authority injection":   func() { conn.Host = host + "@example.org" },
		"unscoped":              func() { site.LAN = netip.MustParsePrefix("0.0.0.0/0") },
		"missing prefix":        func() { site.LAN = netip.Prefix{} },
		"noncanonical prefix":   func() { site.LAN = netip.MustParsePrefix("192.168.1.2/24") },
		"public subnet": func() {
			site.LAN = netip.MustParsePrefix("203.0.113.0/24")
			site.Listener = netip.MustParseAddr("203.0.113.2")
			conn.Local = netip.AddrPortFrom(site.Listener, 443)
			conn.Peer = netip.MustParseAddr("203.0.113.7")
		},
	} {
		t.Run(name, func(t *testing.T) {
			before, original := site, conn
			defer func() { site, conn = before, original }()
			change()
			check(t, false)
		})
	}
	for _, addr := range []string{"192.168.1.0", "192.168.1.255", "192.168.1.2", "10.4.0.2", "127.0.0.1", "203.0.113.7", "::ffff:192.168.1.7", "fd00::1"} {
		before := conn
		conn.Peer = netip.MustParseAddr(addr)
		check(t, false)
		conn = before
	}
	conn.Host = host + ":443"
	check(t, true)
	db := runtime.observed["database"]
	delete(runtime.observed, "database")
	check(t, false)
	runtime.observed["database"] = db
	roots.FamilyVerifiedDisabled = false
	check(t, false)
	roots.FamilyVerifiedDisabled = true
	saved, err := repo.Get(ctx, i.App)
	if err != nil {
		t.Fatal(err)
	}
	for _, mutate := range []func(*registry.Application){
		func(r *registry.Application) { r.Grants = nil },
		func(r *registry.Application) { r.PublisherKey = "" },
		func(r *registry.Application) { r.PublisherKey = "other" },
		func(r *registry.Application) { r.ContentDigest = "other" },
		func(r *registry.Application) { r.PublisherName = "other" },
		func(r *registry.Application) { r.PublisherRevoked = true },
		func(r *registry.Application) { r.Trust = "signed" },
		func(r *registry.Application) { r.Digest = "changed" },
		func(r *registry.Application) { r.Status = "stopped" },
	} {
		changed := saved
		mutate(&changed)
		if err := repo.Save(ctx, changed); err != nil {
			t.Fatal(err)
		}
		check(t, false)
	}
	if err := repo.Save(ctx, saved); err != nil {
		t.Fatal(err)
	}
	check(t, true)
	site.Enabled = false
	check(t, false)
	site.Enabled = true
	action("stop", 204)
	check(t, false)
	runtime.failStart = "immich-server"
	action("start", 503)
	check(t, false)
	action("stop", 204)
	runtime.failStart = ""
	action("start", 204)
	check(t, true)
	action("stop", 204)
	check(t, false)
}
