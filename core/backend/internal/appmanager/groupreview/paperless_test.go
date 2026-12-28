package groupreview

import (
	"context"
	"encoding/json"
	"maps"
	"os"
	"strings"
	"testing"
	"time"

	"usecloudos/backend/internal/apppackage/upstreamlock"
	"usecloudos/backend/internal/manifest"
	g "usecloudos/backend/internal/manifest/groupcandidate"
	"usecloudos/backend/internal/registry"
)

type paperFixture struct {
	raw                []byte
	selected, approved PaperlessSelection
	peers              []PaperlessSelection
	roots              g.DataRoots
	rows               []registry.Application
	revoked            bool
	revokeAfter        int
}

func (f *paperFixture) CurrentPaperless(_ context.Context, i g.Instance) (PaperlessSnapshot, bool) {
	if f.revokeAfter > 0 {
		f.revokeAfter--
		if f.revokeAfter == 0 {
			f.rows[0].PublisherRevoked = true
		}
	}
	return PaperlessSnapshot{Selection: f.approved, Peers: f.peers, Roots: f.roots, Rows: f.rows}, !f.revoked && i == f.approved.Instance
}
func (f *paperFixture) plan(ctx context.Context) (PaperlessPlan, error) {
	return PlanPaperless(ctx, f.raw, f.selected, f)
}

func paperApp(t *testing.T, id string, n byte) *paperFixture {
	t.Helper()
	raw, err := os.ReadFile("testdata/paperless.yaml")
	if err != nil {
		t.Fatal(err)
	}
	raw = []byte(strings.ReplaceAll(string(raw), "paperless-a", id))
	i := g.Instance{App: id, Version: "0.1.0", Generation: [16]byte{n}, Digest: strings.Repeat("d", 64)}
	roots := g.DataRoots{AppData: "/fixture/apps", Shared: "/fixture/shared", Family: "/fixture/family", Local: true}
	row := registry.Application{DataPath: roots.AppData + "/" + id, Digest: i.Digest, Grants: []string{"storage.app-data"}, UpdatedAt: time.Unix(123, 0)}
	row.Manifest.Metadata.ID = id
	row.Manifest.Metadata.Version = i.Version
	row.Manifest.Permissions = []string{"storage.app-data"}
	row.Manifest.Runtime.Type = g.GroupCandidateType
	area := func(s, path string, j byte) PaperlessArea { return PaperlessArea{s, path, g.AreaID{n, j}, true, true} }
	sel := PaperlessSelection{Instance: i, Revision: row.Snapshot(), Areas: [6]PaperlessArea{
		area("web", "/usr/src/paperless/data", 1), area("web", "/usr/src/paperless/media", 2),
		area("web", "/usr/src/paperless/consume", 3), area("web", "/usr/src/paperless/export", 4),
		area("database", "/var/lib/postgresql", 5), area("broker", "/data", 6),
	}, Credentials: [3]PaperlessCredential{
		{[16]byte{n, 7}, DatabaseLogin, [2]string{"web", "database"}},
		{[16]byte{n, 8}, ServiceLogin, [2]string{"web", "broker"}},
		{[16]byte{n, 9}, ServiceLogin, [2]string{"web", ""}},
	}}
	return &paperFixture{raw: raw, selected: sel, approved: sel, peers: []PaperlessSelection{}, roots: roots, rows: []registry.Application{row}}
}

func TestPaperlessProposal(t *testing.T) {
	ctx := t.Context()
	a, b := paperApp(t, "paperless-a", 1), paperApp(t, "paperless-b", 2)
	if _, err := manifest.Parse(a.raw); err == nil {
		t.Fatal("production admitted fixture")
	}
	a.peers = []PaperlessSelection{b.selected}
	b.peers = []PaperlessSelection{a.selected}
	a.rows = append(a.rows, b.rows[0])
	b.rows = a.rows
	p, err := a.plan(ctx)
	if err != nil {
		t.Fatal(err)
	}
	q, err := b.plan(ctx)
	if err != nil || p.SameAllocation(ctx, q) {
		t.Fatal("cross app")
	}
	order, err := p.candidate.Plan()
	if err != nil || order.Start[2] != "web" {
		t.Fatal("dependency order")
	}
	states := map[g.Member]g.ServiceObservation{}
	for _, svc := range order.Start {
		states[g.Member{Instance: a.selected.Instance, Service: svc}] = g.ServiceObservation{Execution: g.ExecutionAbsent}
	}
	member := func(id string) g.Member { return g.Member{Instance: a.selected.Instance, Service: id} }
	sample := func() PaperlessSample {
		return PaperlessSample{a.selected.Revision, true, [2]PaperlessEdge{{member("web"), member("database"), 5432}, {member("web"), member("broker"), 6379}}, maps.Clone(states)}
	}
	seq := []PaperlessSample{sample()}
	for _, svc := range order.Start {
		m := g.Member{Instance: a.selected.Instance, Service: svc}
		states[m] = g.ServiceObservation{Execution: g.ExecutionStopped}
		seq = append(seq, sample())
		states[m] = g.ServiceObservation{Execution: g.ExecutionRunning, Health: g.HealthReady}
		seq = append(seq, sample())
	}
	recreated, err := a.plan(ctx)
	if err != nil || !p.SameAllocation(ctx, recreated) || !p.ReviewStart(ctx, seq) || !recreated.ReviewStart(ctx, seq) || q.ReviewStart(ctx, seq) || p.ReviewStart(ctx, seq[:5]) {
		t.Fatal("lifecycle")
	}
	for _, change := range []func(*PaperlessSample){
		func(s *PaperlessSample) { s.PrivateOnly = false },
		func(s *PaperlessSample) { s.Edges[0].To.Instance = b.selected.Instance },
		func(s *PaperlessSample) { s.Edges[1].Port = 8000 },
		func(s *PaperlessSample) { s.Edges[0].From = member("broker") },
		func(s *PaperlessSample) { s.Revision = "" },
	} {
		bad := append([]PaperlessSample(nil), seq...)
		change(&bad[2])
		if p.ReviewStart(ctx, bad) {
			t.Fatal("accepted inconsistent private topology")
		}
	}
	early := append([]PaperlessSample(nil), seq[:5]...)
	for j := range early {
		early[j].States = maps.Clone(early[j].States)
		early[j].States[member("web")] = states[member("web")]
	}
	if p.ReviewStart(ctx, early) {
		t.Fatal("web started before dependencies")
	}
	want := unknownReview()
	want.Package = ReviewCandidate
	v := p.Preview(ctx)
	if v.Review != want || v.ImageProfile != ReviewBlocked || v.Restore != ReviewUnknown || v.RussianOCR != ReviewUnknown || v.GUI != ReviewBlocked || v.Placement != ReviewBlocked {
		t.Fatal("false readiness")
	}
	if raw, err := json.Marshal([]any{p, a.selected}); err != nil || string(raw) != "[{},{}]" {
		t.Fatal("leak")
	}
	a.peers[0].Areas[2].ID = a.selected.Areas[3].ID
	if p.ReviewStart(ctx, seq) {
		t.Fatal("peer alias")
	}
	a.peers[0] = b.selected
	a.peers[0].Credentials[2].Scope = a.selected.Credentials[0].Scope
	if p.ReviewStart(ctx, seq) {
		t.Fatal("cross credential")
	}
	a.peers[0] = b.selected
	a.approved.Areas[2].ID = g.AreaID{42}
	if p.SameAllocation(ctx, recreated) {
		t.Fatal("consume remap")
	}
	a.approved = a.selected
	a.revoked = true
	if p.ReviewStart(ctx, seq) || p.Preview(ctx).Review != unknownReview() {
		t.Fatal("revoked")
	}
}

func TestPaperlessDenied(t *testing.T) {
	for name, edit := range map[string]func(*paperFixture){
		"shared":         func(f *paperFixture) { f.roots.Shared = f.roots.AppData },
		"family":         func(f *paperFixture) { f.roots.Family = f.rows[0].DataPath },
		"unconfirmed":    func(f *paperFixture) { f.peers = nil },
		"denied":         func(f *paperFixture) { f.rows[0].Grants = nil },
		"stale":          func(f *paperFixture) { f.rows[0].UpdatedAt = time.Unix(124, 0) },
		"sync originals": func(f *paperFixture) { f.selected.Areas[2].Dedicated = false },
		"link":           func(f *paperFixture) { f.selected.Areas[2].NoLinks = false },
		"alias":          func(f *paperFixture) { f.selected.Areas[2].ID = f.selected.Areas[1].ID },
		"pg17":           func(f *paperFixture) { f.selected.Areas[4].Target += "/data" },
		"escape":         func(f *paperFixture) { f.selected.Areas[2].Target += "/../media" },
		"wrong owner":    func(f *paperFixture) { f.selected.Areas[4].Service = "broker" },
		"wrong purpose":  func(f *paperFixture) { f.selected.Credentials[0].Purpose = ServiceLogin },
		"wrong service":  func(f *paperFixture) { f.raw = []byte(strings.ReplaceAll(string(f.raw), "broker", "cache")) },
		"default credential": func(f *paperFixture) {
			f.raw = []byte(strings.Replace(string(f.raw), "id: database", "id: database\n        environment: {POSTGRES_PASSWORD: fixture}", 1))
		},
		"recipient":    func(f *paperFixture) { f.selected.Credentials[0].Recipients[1] = "broker" },
		"shared scope": func(f *paperFixture) { f.selected.Credentials[1].Scope = f.selected.Credentials[0].Scope },
		"missing":      func(f *paperFixture) { f.selected.Credentials[2] = PaperlessCredential{} },
		"dependency": func(f *paperFixture) {
			f.raw = []byte(strings.ReplaceAll(string(f.raw), "database, broker", "database"))
		},
		"port": func(f *paperFixture) { f.raw = []byte(strings.ReplaceAll(string(f.raw), "8000", "5432")) },
		"image": func(f *paperFixture) {
			f.raw = []byte(strings.ReplaceAll(string(f.raw), "ghcr.io", "other.invalid"))
		},
		"env": func(f *paperFixture) { f.raw = append(f.raw, []byte("env: {PAPERLESS_OCR_LANGUAGE: rus}\n")...) },
	} {
		t.Run(name, func(t *testing.T) {
			f := paperApp(t, "paperless-a", 1)
			edit(f)
			f.approved = f.selected
			if _, err := f.plan(t.Context()); err == nil {
				t.Fatal("accepted")
			}
		})
	}
}

func TestPaperlessLockedRoles(t *testing.T) {
	meta, err := upstreamlock.PaperlessSnapshot()
	if err != upstreamlock.ErrPaperlessProfile {
		t.Fatal("review profile changed")
	}
	images := []upstreamlock.PaperlessImage{meta.Webserver, meta.Broker, meta.DB}
	for i, img := range images {
		other := images[(i+1)%len(images)]
		leaf := img.Repository + "@" + img.ManifestDigest
		for name, sub := range map[string]string{"index": img.Repository + "@" + img.IndexDigest, "tag": img.Repository + ":" + img.Tag, "wrong leaf": img.Repository + "@" + other.ManifestDigest, "wrong service": other.Repository + "@" + other.ManifestDigest, "foreign": "other.invalid/app@" + img.ManifestDigest} {
			t.Run(img.Service+"/"+name, func(t *testing.T) {
				f := paperApp(t, "paperless-a", 1)
				if strings.Count(string(f.raw), leaf) != 1 {
					t.Fatal("missing exact fixture leaf")
				}
				f.raw = []byte(strings.Replace(string(f.raw), leaf, sub, 1))
				if _, err := f.plan(t.Context()); err == nil {
					t.Fatal("accepted substitution")
				}
			})
		}
	}
}

func TestPaperlessRegistryRecheck(t *testing.T) {
	ctx := t.Context()
	f := paperApp(t, "paperless-a", 1)
	f.rows[0].PublisherRevoked = true
	if _, err := f.plan(ctx); err == nil {
		t.Error("initial revocation ignored")
	}
	for name, change := range map[string]func(*paperFixture){
		"publisher":   func(f *paperFixture) { f.rows[0].PublisherRevoked = true },
		"grant":       func(f *paperFixture) { f.rows[0].Grants = nil },
		"extra grant": func(f *paperFixture) { f.rows[0].Grants = append(f.rows[0].Grants, "storage.shared.read") },
		"path":        func(f *paperFixture) { f.rows[0].DataPath = f.roots.Shared },
		"moved root": func(f *paperFixture) {
			f.roots.AppData = "/fixture/moved"
			f.rows[0].DataPath = f.roots.AppData + "/" + f.selected.Instance.App
		},
		"overlap":  func(f *paperFixture) { f.roots.Family = f.roots.AppData },
		"version":  func(f *paperFixture) { f.rows[0].Manifest.Metadata.Version = "0.2.0" },
		"missing":  func(f *paperFixture) { f.rows = nil },
		"digest":   func(f *paperFixture) { f.rows[0].Digest = strings.Repeat("c", 64) },
		"revision": func(f *paperFixture) { f.rows[0].UpdatedAt = time.Unix(125, 0) },
		"during":   func(f *paperFixture) { f.revokeAfter = 2 },
		"final":    func(f *paperFixture) { f.revokeAfter = 3 },
	} {
		t.Run(name, func(t *testing.T) {
			f := paperApp(t, "paperless-a", 1)
			p, err := f.plan(ctx)
			if err != nil {
				t.Fatal(err)
			}
			member := func(id string) g.Member { return g.Member{Instance: f.selected.Instance, Service: id} }
			ready := g.ServiceObservation{Execution: g.ExecutionRunning, Health: g.HealthReady}
			seq := []PaperlessSample{{Revision: f.selected.Revision, PrivateOnly: true, Edges: [2]PaperlessEdge{{member("web"), member("database"), 5432}, {member("web"), member("broker"), 6379}}, States: map[g.Member]g.ServiceObservation{member("web"): ready, member("database"): ready, member("broker"): ready}}}
			if !p.ReviewStart(ctx, seq) {
				t.Fatal("invalid control")
			}
			change(f)
			if p.ReviewStart(ctx, seq) {
				t.Error("accepted stale registry")
			}
			if f.revokeAfter != 0 {
				t.Error("missed observation boundary")
			}
			if len(f.rows) > 0 && name != "digest" && name != "revision" && f.rows[0].Snapshot() != f.selected.Revision {
				t.Fatal("fixture unexpectedly changed revision")
			}
			if p.Preview(ctx).Review != unknownReview() || p.SameAllocation(ctx, p) {
				t.Error("stale candidate")
			}
		})
	}
}
