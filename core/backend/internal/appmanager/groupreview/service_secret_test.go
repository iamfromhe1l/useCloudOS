package groupreview

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"usecloudos/backend/internal/appmanager"
	"usecloudos/backend/internal/apppackage"
	g "usecloudos/backend/internal/manifest/groupcandidate"
	"usecloudos/backend/internal/registry"
	"usecloudos/backend/internal/registrytest"
)

// Start at the already-bound declaration boundary. Signature verification
// belongs to the existing signed distribution tests, not this fake.
func secretFixture(t *testing.T, app string) (*Lifecycle, Inspection) {
	t.Helper()
	raw, err := os.ReadFile("../../apppackage/testdata/immich-v3.4.2/candidate.yaml")
	if err != nil {
		t.Fatal(err)
	}
	c, err := g.ParseGroupCandidate(raw)
	if err != nil {
		t.Fatal(err)
	}
	c.Metadata.ID = app
	data, err := c.PlanData(g.DataOwners{Media: "immich-server", Postgres: "database", ModelCache: "immich-machine-learning"})
	if err != nil {
		t.Fatal(err)
	}
	i := g.Instance{App: app, Version: c.Metadata.Version, Digest: strings.Repeat("a", 64), Generation: [16]byte{1}}
	v := Inspection{Current: i, Roots: g.DataRoots{AppData: "/fixture/apps", Shared: "/fixture/shared", Local: true, FamilyVerifiedDisabled: true}, Members: map[g.Member]MemberState{}}
	row := registry.Application{Digest: i.Digest, DataPath: v.Roots.AppData + "/" + app, Grants: []string{"storage.app-data"}, Trust: "verified", PublisherKey: "fixture", PublisherName: "test", ContentDigest: "synthetic", Status: "stopped"}
	row.UpdatedAt = time.Unix(100, 0)
	row.Manifest.Metadata = c.Metadata
	row.Manifest.Runtime.Type = c.Runtime.Type
	row.Manifest.Permissions = c.Permissions
	repo := registrytest.New()
	if err := repo.Save(t.Context(), row); err != nil {
		t.Fatal(err)
	}
	retained, err := data.CheckPlacement(v.Roots, []registry.Application{row})
	if err != nil {
		t.Fatal(err)
	}
	manager := &appmanager.Manager{Repository: repo, DataRoot: v.Roots.AppData, KeyAllowed: func(context.Context, string) bool { return true }, ResolveTrust: func(_ context.Context, p *apppackage.Package) error { p.Trust = "verified"; return nil }}
	order, err := c.Plan()
	if err != nil {
		t.Fatal(err)
	}
	l := &Lifecycle{deployment: deployment{manager: manager, instance: i, data: data, retained: retained, images: map[string]string{}, signature: apppackage.Signature{KeyID: row.PublisherKey, PublisherName: row.PublisherName, Digest: row.ContentDigest}}, intent: g.StartGroup, order: order}
	for _, service := range c.Runtime.Group.Services {
		m := g.Member{Instance: i, Service: service.ID}
		l.images[m.Service] = service.Image
		s := MemberState{ContainerID: "fixture-" + m.Service, Image: service.Image, RestartPolicy: "no", NetworkMode: "none", Volumes: []Volume{}}
		s.Execution = g.ExecutionStopped
		if target, ok := data.Target(m.Service); ok {
			s.Volumes = []Volume{{Owner: m, Target: target}}
		}
		v.Members[m] = s
	}
	return l, v
}

func revision(l *Lifecycle) string {
	return (registry.Application{Digest: l.instance.Digest, UpdatedAt: time.Unix(100, 0)}).Snapshot()
}

func TestSecretLifecycle(t *testing.T) {
	l, v := secretFixture(t, "app-a")
	ctx := t.Context()
	db := g.Member{Instance: v.Current, Service: "database"}
	web := g.Member{Instance: v.Current, Service: "immich-server"}
	ids := []string{db.Service, web.Service}
	r, first, ok := l.NewSecret(DatabaseLogin, revision(l), ids...)
	if !ok {
		t.Fatal("generation")
	}
	ids[0] = "redis"
	w, ok := r.Start(first, v.Current)
	if !ok {
		t.Fatal("start")
	}
	// Only this adapter knows the marker. No string enters the review.
	markers := map[SecretVersion]string{first: "synthetic-first"}
	received := map[g.Member]string{}
	accept := func(key SecretVersion, to g.Member) bool {
		marker, ok := markers[key]
		if ok {
			received[to] = marker
		}
		return ok
	}
	if w.Deliver(ctx, l, v, DatabaseLogin, web, accept) || !w.Deliver(ctx, l, v, DatabaseLogin, db, accept) || w.Deliver(ctx, l, v, DatabaseLogin, db, accept) {
		t.Fatal("order or replay")
	}
	for m, s := range v.Members {
		if m != web {
			s.Execution = g.ExecutionRunning
			s.Health = g.HealthReady
			v.Members[m] = s
		}
	}
	if !w.Deliver(ctx, l, v, DatabaseLogin, web, accept) || received[web] != "synthetic-first" || received[db] != received[web] || len(received) != 2 {
		t.Fatal("recipient set")
	}
	retained := l.retained
	if !w.Stop() || w.Stop() {
		t.Fatal("stop")
	}
	for m, s := range v.Members {
		s.Execution = g.ExecutionStopped
		s.Health = g.HealthUnknown
		s.ContainerID += "-replacement"
		v.Members[m] = s
	}
	next, ok := r.Start(first, v.Current)
	if !ok || w.Stop() || w.Deliver(ctx, l, v, DatabaseLogin, db, accept) || !next.Deliver(ctx, l, v, DatabaseLogin, db, accept) || l.retained != retained {
		t.Fatal("restart")
	}
	second, ok := r.Rotate(first)
	if !ok || second == first || next.Stop() || r.Revoke(first) {
		t.Fatal("rotate")
	}
	if _, ok := r.Rotate(first); ok {
		t.Fatal("stale rotate")
	}
	if _, ok := r.Start(first, v.Current); ok {
		t.Fatal("stale start")
	}
	markers[second] = "synthetic-second"
	current, ok := r.Start(second, v.Current)
	if !ok || !current.Deliver(ctx, l, v, DatabaseLogin, db, accept) || received[db] != "synthetic-second" {
		t.Fatal("changed material")
	}
	if !current.Stop() {
		t.Fatal("stop before revoke")
	}
	pending, _ := r.Start(second, v.Current)
	if !r.Revoke(second) || pending.Deliver(ctx, l, v, DatabaseLogin, db, accept) || r.Revoke(second) {
		t.Fatal("revoked")
	}
	if _, ok := r.Start(second, v.Current); ok {
		t.Fatal("revoked start")
	}
	if _, ok := r.Rotate(second); ok {
		t.Fatal("resurrection")
	}
	for _, handle := range []any{r, first, current} {
		raw, err := json.Marshal(handle)
		if err != nil || string(raw) != "{}" {
			t.Fatal("wire exposure")
		}
		for _, format := range []string{"%v", "%+v", "%#v"} {
			if s := fmt.Sprintf(format, handle); s != "[secret reference]" && s != "[secret version]" && s != "[secret session]" {
				t.Fatal("diagnostic exposure")
			}
		}
	}
}

func TestSecretScope(t *testing.T) {
	l, v := secretFixture(t, "app-a")
	b, other := secretFixture(t, "app-b")
	for _, ids := range [][]string{nil, {""}, {"database", "database"}, {"database", "unknown"}} {
		if _, _, ok := l.NewSecret(DatabaseLogin, revision(l), ids...); ok {
			t.Fatal("invalid recipients")
		}
	}
	r, key, _ := l.NewSecret(DatabaseLogin, revision(l), "database")
	_, foreign, _ := b.NewSecret(DatabaseLogin, revision(b), "database")
	_, sibling, _ := l.NewSecret(DatabaseLogin, revision(l), "database")
	for _, bad := range []SecretVersion{{}, foreign, sibling} {
		if _, ok := r.Start(bad, v.Current); ok || r.Revoke(bad) {
			t.Fatal("foreign reference")
		}
	}
	ctx := t.Context()
	db := g.Member{Instance: v.Current, Service: "database"}
	deny := func(SecretVersion, g.Member) bool { t.Fatal("unexpected adapter call"); return false }
	for name, change := range map[string]func(*g.Instance){
		"app":        func(i *g.Instance) { i.App = other.Current.App },
		"version":    func(i *g.Instance) { i.Version = "9.0.0" },
		"digest":     func(i *g.Instance) { i.Digest = strings.Repeat("b", 64) },
		"generation": func(i *g.Instance) { i.Generation[1]++ },
	} {
		t.Run(name, func(t *testing.T) {
			m := db
			change(&m.Instance)
			if _, ok := r.Start(key, m.Instance); ok {
				t.Fatal("wrong scope")
			}
			w, ok := r.Start(key, v.Current)
			if !ok || w.Deliver(ctx, l, v, DatabaseLogin, m, deny) || !w.Stop() {
				t.Fatal("wrong member")
			}
		})
	}
	w, _ := r.Start(key, v.Current)
	if _, ok := r.Start(key, v.Current); ok {
		t.Fatal("overlapping session")
	}
	for _, id := range []string{"redis", "unknown", "immich-server"} {
		w.Deliver(ctx, l, v, DatabaseLogin, g.Member{Instance: v.Current, Service: id}, deny)
	}
	w.Deliver(ctx, l, v, ServiceLogin, db, deny)
	w.Deliver(ctx, b, other, DatabaseLogin, db, deny)
	w.Deliver(ctx, l, other, DatabaseLogin, db, deny)
	w.Deliver(ctx, l, Inspection{}, DatabaseLogin, db, deny)
	w.Deliver(ctx, l, v, DatabaseLogin, db, nil)
	cancelled, cancel := context.WithCancel(ctx)
	cancel()
	w.Deliver(cancelled, l, v, DatabaseLogin, db, deny)
	state := v.Members[db]
	state.Health = g.HealthReady
	v.Members[db] = state
	w.Deliver(ctx, l, v, DatabaseLogin, db, deny)
	state.Health = g.HealthUnknown
	v.Members[db] = state
	l.manager.KeyAllowed = func(context.Context, string) bool { return false }
	w.Deliver(ctx, l, v, DatabaseLogin, db, deny)
	l.manager.KeyAllowed = func(context.Context, string) bool { return true }
	called := false
	if w.Deliver(ctx, l, v, DatabaseLogin, db, func(SecretVersion, g.Member) bool { called = true; return false }) || !called {
		t.Fatal("adapter failure")
	}
	w.Deliver(ctx, l, v, DatabaseLogin, db, deny)
	if (SecretRef{}).Revoke(key) || (SecretSession{}).Stop() || (SecretSession{}).Deliver(ctx, l, v, DatabaseLogin, db, deny) {
		t.Fatal("zero")
	}
}

func TestSecretSingleConsumption(t *testing.T) {
	l, v := secretFixture(t, "app-a")
	r, k, _ := l.NewSecret(DatabaseLogin, revision(l), "database")
	w, _ := r.Start(k, v.Current)
	m := g.Member{Instance: v.Current, Service: "database"}
	var calls, success atomic.Int32
	var wg sync.WaitGroup
	for range 16 {
		wg.Go(func() {
			if w.Deliver(t.Context(), l, v, DatabaseLogin, m, func(SecretVersion, g.Member) bool { calls.Add(1); return true }) {
				success.Add(1)
			}
		})
	}
	wg.Wait()
	if calls.Load() != 1 || success.Load() != 1 {
		t.Fatal("multiple deliveries")
	}
}

func TestSecretRevision(t *testing.T) {
	l, v := secretFixture(t, "app-a")
	for _, rev := range []string{"", strings.Repeat("z", 64)} {
		if _, _, ok := l.NewSecret(DatabaseLogin, rev, "database"); ok {
			t.Fatal("invalid revision")
		}
	}
	if _, _, ok := l.NewSecret(0, revision(l), "database"); ok {
		t.Fatal("unknown purpose")
	}
	ctx := t.Context()
	db := g.Member{Instance: v.Current, Service: "database"}
	r, k, _ := l.NewSecret(DatabaseLogin, revision(l), "database")
	w, _ := r.Start(k, v.Current)
	repo := l.manager.Repository
	row, err := repo.Get(ctx, v.Current.App)
	if err != nil {
		t.Fatal(err)
	}
	for _, ts := range []time.Time{{}, time.Unix(101, 0)} {
		row.UpdatedAt = ts
		if err := repo.Save(ctx, row); err != nil {
			t.Fatal(err)
		}
		if w.Deliver(ctx, l, v, DatabaseLogin, db, func(SecretVersion, g.Member) bool { t.Fatal("stale revision reached adapter"); return true }) {
			t.Fatal("stale")
		}
	}
	fresh, key, _ := l.NewSecret(DatabaseLogin, row.Snapshot(), "database")
	renewed, _ := fresh.Start(key, v.Current)
	if !renewed.Deliver(ctx, l, v, DatabaseLogin, db, func(version SecretVersion, to g.Member) bool { return version == key && version != k && to == db }) {
		t.Fatal("reviewed replacement")
	}
}

func TestSecretRecipientIsolation(t *testing.T) {
	l, v := secretFixture(t, "app-a")
	db := g.Member{Instance: v.Current, Service: "database"}
	// Database is the next eligible start but not a recipient of this key.
	onlyWeb, key, _ := l.NewSecret(ServiceLogin, revision(l), "immich-server")
	webStart, _ := onlyWeb.Start(key, v.Current)
	deny := func(SecretVersion, g.Member) bool { t.Fatal("cross-service delivery"); return false }
	if webStart.Deliver(t.Context(), l, v, ServiceLogin, db, deny) {
		t.Fatal("recipient")
	}
	independent, dbKey, _ := l.NewSecret(ServiceLogin, revision(l), db.Service)
	dbStart, _ := independent.Start(dbKey, v.Current)
	if dbKey == key || !onlyWeb.Revoke(key) || !dbStart.Deliver(t.Context(), l, v, ServiceLogin, db, func(k SecretVersion, m g.Member) bool { return k == dbKey && m == db }) {
		t.Fatal("independent credential")
	}
}
