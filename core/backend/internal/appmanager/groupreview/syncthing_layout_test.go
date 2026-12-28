package groupreview

import (
	"encoding/json"
	"testing"
	g "usecloudos/backend/internal/manifest/groupcandidate"
)

func (f *syncFixture) layout(exec g.ExecutionState) SyncthingLayoutSample {
	member := g.Member{Instance: f.selected.Instance, Service: "syncthing"}
	v := f.sample(g.ExecutionStopped)[member].Attached
	v[0].Target = "/var/syncthing"
	o := f.sample(exec)[member]
	if exec != g.ExecutionAbsent {
		o.Attached[0].Target = v[0].Target
	}
	return SyncthingLayoutSample{Member: member, Volumes: v, Observation: o,
		Folders:     []SyncFolder{{Path: "/data", Mode: f.selected.Mode}},
		PrivateHome: true, DedicatedFolder: true, DisjointBacking: true, NoSymlinks: true,
		EntrypointUser: EntrypointNonRoot, NonRootOwner: true, UnmodifiedEntrypoint: true, NoOverrides: true, NoCapabilities: true,
		ConfigPresent: true, DefaultFolderAbsent: true, NetworkDisabled: true}
}

func TestSyncthingImageLayout(t *testing.T) {
	ctx := t.Context()
	a, b := syncApp(t, "syncthing-a", 1), syncApp(t, "syncthing-b", 2)
	p, err := a.plan(ctx)
	if err != nil {
		t.Fatal(err)
	}
	b.peers = []g.DataIdentity{p.retained}
	other, err := b.plan(ctx)
	if err != nil {
		t.Fatal(err)
	}
	a.peers = []g.DataIdentity{other.retained}
	start := func(f *syncFixture) []SyncthingLayoutSample {
		return []SyncthingLayoutSample{f.layout(g.ExecutionAbsent), f.layout(g.ExecutionStopped), f.layout(g.ExecutionRunning)}
	}
	check := func(samples []SyncthingLayoutSample) bool {
		return p.ReviewImageLayout(ctx, g.StartGroup, a.roots, a.rows, samples)
	}
	seq := start(a)
	if !check(seq) || !p.ReviewImageLayout(ctx, g.StopGroup, a.roots, a.rows, []SyncthingLayoutSample{seq[2], seq[1]}) || !check(seq) || check(start(b)) || !other.ReviewImageLayout(ctx, g.StartGroup, b.roots, b.rows, start(b)) {
		t.Fatal("isolated recreate")
	}
	if seq[1].Observation.Attached[0].Target != "/var/syncthing" || p.Preview(ctx).Layout != ReviewBlocked {
		t.Fatal("input mutation or admission")
	}
	if raw, err := json.Marshal(seq[1]); err != nil || string(raw) != "{}" {
		t.Fatal("disclosure")
	}
	for name, change := range map[string]func(*SyncthingLayoutSample){
		"child only": func(x *SyncthingLayoutSample) { x.Volumes[0].Target += "/config" },
		"anonymous":  func(x *SyncthingLayoutSample) { x.Volumes = x.Volumes[1:] },
		"shadow": func(x *SyncthingLayoutSample) {
			x.Observation.Attached = append(x.Observation.Attached, g.DataVolume{Target: "/var/syncthing/config"})
		},
		"nested":             func(x *SyncthingLayoutSample) { x.Volumes[1].Target = "/var/syncthing/Sync" },
		"foreign":            func(x *SyncthingLayoutSample) { x.Observation.Attached[1].Source = b.selected.Folder },
		"alias":              func(x *SyncthingLayoutSample) { x.DisjointBacking = false },
		"symlink":            func(x *SyncthingLayoutSample) { x.NoSymlinks = false },
		"shared":             func(x *SyncthingLayoutSample) { x.DedicatedFolder = false },
		"root entrypoint":    func(x *SyncthingLayoutSample) { x.EntrypointUser = EntrypointRoot },
		"unknown entrypoint": func(x *SyncthingLayoutSample) { x.EntrypointUser = EntrypointUnknown },
		"invalid entrypoint": func(x *SyncthingLayoutSample) { x.EntrypointUser = 255 },
		"root owner":         func(x *SyncthingLayoutSample) { x.NonRootOwner = false },
		"env":                func(x *SyncthingLayoutSample) { x.NoOverrides = false },
		"cap":                func(x *SyncthingLayoutSample) { x.NoCapabilities = false },
		"bootstrap":          func(x *SyncthingLayoutSample) { x.ConfigPresent = false },
		"default":            func(x *SyncthingLayoutSample) { x.DefaultFolderAbsent = false },
		"extra":              func(x *SyncthingLayoutSample) { x.Folders = append(x.Folders, SyncFolder{Path: "~/Sync"}) },
		"escape":             func(x *SyncthingLayoutSample) { x.Folders[0].Path = "/data/../var/syncthing" },
		"mode":               func(x *SyncthingLayoutSample) { x.Folders[0].Mode = SendReceive },
		"network":            func(x *SyncthingLayoutSample) { x.NetworkDisabled = false },
	} {
		t.Run(name, func(t *testing.T) {
			bad := start(a)
			change(&bad[1])
			if check(bad) {
				t.Fatal("accepted")
			}
		})
	}
	a.remaining = 4
	if check(seq) || !a.revoked {
		t.Fatal("mid-review revocation")
	}
}
