package groupreview

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"strings"
	"testing"
	"time"

	"usecloudos/backend/internal/apppackage/upstreamlock"
	"usecloudos/backend/internal/manifest"
	g "usecloudos/backend/internal/manifest/groupcandidate"
	"usecloudos/backend/internal/registry"
)

const fixturePin = "ghcr.io/syncthing/syncthing@sha256:a250857548bf876094264846dc34fb3edfdb41421d84325596d16a138a21e4f5"

type syncFixture struct {
	raw                []byte
	selected, approved SyncthingSelection
	roots              g.DataRoots
	rows               []registry.Application
	areas              []g.ServiceArea
	revoked            bool
	remaining          int
	peers              []g.DataIdentity
}

func (f *syncFixture) CurrentSyncSelection(_ context.Context, i g.Instance) (SyncthingSelection, []g.DataIdentity, bool) {
	if f.remaining > 0 {
		f.remaining--
		if f.remaining == 0 {
			f.revoked = true
		}
	}
	return f.approved, f.peers, !f.revoked && i == f.approved.Instance
}

func syncApp(t *testing.T, app string, n byte) *syncFixture {
	t.Helper()
	raw, err := os.ReadFile("testdata/syncthing.yaml")
	if err != nil {
		t.Fatal(err)
	}
	raw = []byte(strings.ReplaceAll(string(raw), "syncthing-a", app))
	i := g.Instance{App: app, Version: "0.0.1", Generation: [16]byte{n}, Digest: strings.Repeat("d", 64)}
	roots := g.DataRoots{AppData: "/fixture/apps", Shared: "/fixture/shared", Family: "/fixture/family", Local: true}
	row := registry.Application{DataPath: roots.AppData + "/" + app, Digest: i.Digest, Grants: []string{"storage.app-data"}, UpdatedAt: time.Unix(123, 0)}
	row.Manifest.Metadata.ID = app
	row.Manifest.Metadata.Version = i.Version
	row.Manifest.Permissions = []string{"storage.app-data"}
	row.Manifest.Runtime.Type = g.GroupCandidateType
	s := SyncthingSelection{Instance: i, Image: fixturePin, Mode: ReceiveOnly, State: g.AreaID{n, 1}, Folder: g.AreaID{n, 2}, Revision: row.Snapshot()}
	area := func(role g.DataRole, id g.AreaID) g.ServiceArea {
		return g.ServiceArea{App: app, Generation: i.Generation, Service: "syncthing", Role: role, Source: id}
	}
	return &syncFixture{peers: []g.DataIdentity{}, raw: raw, selected: s, approved: s, roots: roots, rows: []registry.Application{row}, areas: []g.ServiceArea{area(g.Config, s.State), area(g.Data, s.Folder)}}
}
func (f *syncFixture) plan(ctx context.Context) (SyncthingPlan, error) {
	return PlanSyncthing(ctx, f.raw, f.selected, f, f.areas, f.roots, f.rows)
}
func (f *syncFixture) sample(exec g.ExecutionState) map[g.Member]g.DataObservation {
	s := f.selected
	o := g.DataObservation{State: g.ServiceObservation{Execution: exec}, Revision: s.Revision, IsolationVerified: true, Retained: []g.AreaID{s.State, s.Folder}, Attached: []g.DataVolume{}}
	if exec != g.ExecutionAbsent {
		o.Attached = []g.DataVolume{{Source: s.State, Role: g.Config, Target: "/config", Access: g.ReadWrite}, {Source: s.Folder, Role: g.Data, Target: "/data", Access: g.ReadWrite}}
	}
	if exec == g.ExecutionRunning {
		o.State.Health = g.HealthReady
	}
	return map[g.Member]g.DataObservation{{Instance: s.Instance, Service: "syncthing"}: o}
}

func TestSyncthingOffline(t *testing.T) {
	ctx := t.Context()
	a, b := syncApp(t, "syncthing-a", 1), syncApp(t, "syncthing-b", 2)
	if _, err := manifest.Parse(a.raw); err == nil {
		t.Fatal("production admission")
	}
	a.rows = append(a.rows, b.rows[0])
	b.selected.Mode = SendReceive
	b.approved = b.selected
	p, err := a.plan(ctx)
	if err != nil {
		t.Fatal(err)
	}
	b.peers = []g.DataIdentity{p.retained}
	peer, err := b.plan(ctx)
	if err != nil {
		t.Fatal("independent assignments")
	}
	a.peers = []g.DataIdentity{peer.retained}
	view := p.Preview(ctx)
	want := ProjectCandidate("", "", nil)
	want.Package = ReviewCandidate
	if view.Review != want || view.Layout != ReviewBlocked || view.PeerPolicy != ReviewBlocked || view.FolderBackup != ReviewUnknown || view.Devices != ReviewUnknown || view.Mobile != ReviewUnknown || view.ProposedMode != ReceiveOnly || peer.Preview(ctx).ProposedMode != SendReceive || view.Deletions != "may-propagate" {
		t.Fatal("misleading preview")
	}
	payload, err := json.Marshal([]any{view, p, a.selected})
	if err != nil || strings.Contains(string(payload), "/") || strings.Contains(string(payload), a.selected.Revision) || strings.Contains(string(payload), a.selected.Instance.App) || fmt.Sprintf("%#v", p) != "[syncthing candidate]" {
		t.Fatal("private details exposed")
	}
	review := func(intent g.Intent, samples ...map[g.Member]g.DataObservation) bool {
		return p.ReviewTransition(ctx, intent, a.roots, a.rows, samples)
	}
	absent, stopped, running := a.sample(g.ExecutionAbsent), a.sample(g.ExecutionStopped), a.sample(g.ExecutionRunning)
	if !review(g.StartGroup, absent, stopped, running) || !review(g.StopGroup, running, stopped) || !review(g.StartGroup, stopped, running) || p.Preview(ctx) != view {
		t.Fatal("offline transition")
	}
	if review(g.RemoveGroup, stopped, absent) || review(g.StartGroup, absent, running) || review(g.StartGroup, running, running) || review(g.StartGroup, b.sample(g.ExecutionRunning)) {
		t.Fatal("unexpected transition")
	}
	for _, change := range []func(*g.DataObservation){
		func(o *g.DataObservation) { o.IsolationVerified = false },
		func(o *g.DataObservation) { o.Attached[1].Target = "/var/syncthing" },
		func(o *g.DataObservation) { o.Attached[1].Source = o.Attached[0].Source },
		func(o *g.DataObservation) { o.Attached[1].Access = g.ReadOnly },
		func(o *g.DataObservation) { o.Retained = o.Retained[:1] },
		func(o *g.DataObservation) { o.Revision = "stale" },
	} {
		bad := a.sample(g.ExecutionRunning)
		for m, o := range bad {
			change(&o)
			bad[m] = o
		}
		if review(g.StartGroup, bad) {
			t.Fatal("unconfirmed backing")
		}
	}
	b.areas[1].Source = a.selected.State
	b.selected.Folder = a.selected.State
	b.approved = b.selected
	if _, err := b.plan(ctx); err == nil {
		t.Fatal("cross-app area alias missed")
	}
	a.rows[0].Grants = nil
	if review(g.StartGroup, running) {
		t.Fatal("missing grant")
	}
	a.rows[0].Grants = []string{"storage.app-data"}
	a.remaining = 4
	if review(g.StartGroup, stopped, running) || p.Preview(ctx).ProposedMode != "" {
		t.Fatal("withdrawal during review")
	}
}

func TestSyncthingRejected(t *testing.T) {
	ctx := t.Context()
	deny := func(f *syncFixture) {
		t.Helper()
		p, err := f.plan(ctx)
		if err == nil || p.Preview(ctx).Review.Package != ReviewUnknown {
			t.Fatal("invalid selection accepted")
		}
	}
	fresh := func() *syncFixture { return syncApp(t, "syncthing-a", 1) }
	for _, field := range []string{"networkMode: host", "privileged: true", "ports: [22000]", "discovery: true", "relay: true", "nat: true", "device: auto", "folder: /home", "env: {STGUIADDRESS: public}", "mounts: [/]"} {
		f := fresh()
		f.raw = []byte(strings.Replace(string(f.raw), "persistentData: true", "persistentData: true\n        "+field, 1))
		deny(f)
	}
	meta, err := upstreamlock.SyncthingSnapshot()
	if err != upstreamlock.ErrDigestOnly || meta.Repository+"@"+meta.ManifestDigest != fixturePin {
		t.Fatal("expected metadata-only fixture")
	}
	for _, ref := range []string{
		"syncthing/syncthing@" + meta.ManifestDigest,
		"docker.io/syncthing/syncthing@" + meta.ManifestDigest,
		"ghcr.io/syncthing/strelaysrv@" + meta.ManifestDigest,
		"ghcr.io/other/syncthing@" + meta.ManifestDigest,
		meta.Repository + ":" + meta.Tag,
		meta.Repository + ":" + meta.Tag + "@" + meta.ManifestDigest,
		meta.Repository + "@" + meta.IndexDigest,
		meta.Repository + "@" + meta.AttestationManifestDigest,
		meta.Repository + "@sha256:" + strings.Repeat("c", 64),
	} {
		f := fresh()
		f.raw = []byte(strings.Replace(string(f.raw), fixturePin, ref, 1))
		f.selected.Image = ref
		f.approved = f.selected
		deny(f)
	}
	for _, change := range []func(*syncFixture){
		func(f *syncFixture) { f.raw = []byte(strings.Replace(string(f.raw), "8384", "22000", 1)) },
		func(f *syncFixture) {
			f.selected.Image = meta.Repository + "@" + meta.IndexDigest
			f.approved = f.selected
		},
		func(f *syncFixture) { f.approved.Mode = SendReceive },
		func(f *syncFixture) { f.selected.Mode = ""; f.approved = f.selected },
		func(f *syncFixture) { f.approved.Folder = g.AreaID{} },
		func(f *syncFixture) { f.approved.Instance.Generation[0]++ },
		func(f *syncFixture) { f.revoked = true },
		func(f *syncFixture) { f.peers = nil },
		func(f *syncFixture) { f.areas[1].Source = f.selected.State },
		func(f *syncFixture) { f.areas[1].App = "syncthing-b" },
		func(f *syncFixture) { f.areas[0].Source, f.areas[1].Source = f.areas[1].Source, f.areas[0].Source },
		func(f *syncFixture) { f.areas[1].Service = "../other" },
		func(f *syncFixture) { f.rows[0].UpdatedAt = time.Unix(900, 0) },
		func(f *syncFixture) { f.roots.AppData = f.roots.Family },
		func(f *syncFixture) { f.roots.AppData = f.roots.Shared },
		func(f *syncFixture) { f.rows[0].DataPath = "/" },
	} {
		f := fresh()
		change(f)
		deny(f)
	}
	f := fresh()
	cancelled, stop := context.WithCancel(ctx)
	stop()
	if _, err := f.plan(cancelled); err == nil {
		t.Fatal("cancelled")
	}
	if _, err := PlanSyncthing(ctx, f.raw, f.selected, nil, f.areas, f.roots, f.rows); err == nil {
		t.Fatal("no authority")
	}
}
