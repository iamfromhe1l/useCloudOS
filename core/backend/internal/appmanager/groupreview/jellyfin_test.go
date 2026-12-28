package groupreview_test

import (
	"encoding/json"
	"os"
	"slices"
	"strings"
	"testing"
	"time"

	r "usecloudos/backend/internal/appmanager/groupreview"
	"usecloudos/backend/internal/manifest"
	g "usecloudos/backend/internal/manifest/groupcandidate"
	"usecloudos/backend/internal/registry"
)

func jellyfinFixture(t *testing.T, app string, seed byte) ([]byte, r.JellyfinSelection, []g.ServiceArea) {
	t.Helper()
	raw, err := os.ReadFile("testdata/jellyfin.yaml")
	if err != nil {
		t.Fatal(err)
	}
	i := g.Instance{App: app, Version: "0.0.1", Digest: strings.Repeat("a", 64), Generation: [16]byte{seed}}
	var areas []g.ServiceArea
	for j, role := range []g.DataRole{g.Config, g.Cache, g.Media} {
		areas = append(areas, g.ServiceArea{App: app, Generation: i.Generation, Service: "jellyfin", Role: role, Source: g.AreaID{seed, byte(j + 1)}})
	}
	return []byte(strings.ReplaceAll(string(raw), "jellyfin-a", app)), r.JellyfinSelection{Instance: i, Image: "ghcr.io/jellyfin/jellyfin@sha256:" + strings.Repeat("b", 64), Library: areas[2].Source}, areas
}

func TestJellyfinProfile(t *testing.T) {
	raw, s, areas := jellyfinFixture(t, "jellyfin-a", 1)
	if _, err := manifest.Parse(raw); err == nil {
		t.Fatal("production accepted group")
	}
	assertDenied := func(raw []byte, sel r.JellyfinSelection, assigned []g.ServiceArea) {
		t.Helper()
		p, err := r.PlanJellyfin(raw, sel, assigned)
		if err == nil || p.Preview().Review.Package != r.ReviewUnknown || p.Preview().Review.Production != r.ReviewBlocked {
			t.Fatal("invalid candidate accepted")
		}
	}
	for _, field := range []string{"privileged: true", "devices: [/dev/dri]", "networkMode: host", "ports: [8096]", "dlna: true", "mounts: [../../media]", "env: {TOKEN: fixture}", "health: /other"} {
		assertDenied([]byte(strings.Replace(string(raw), "persistentData: true", "persistentData: true\n        "+field, 1)), s, areas)
	}
	for _, pair := range [][2]string{{"8096", "8920"}, {"storage.app-data", "storage.shared.write"}, {"persistentData: true", "persistentData: false"}, {"0.0.1", "0.0.2"}, {"jellyfin-a", "jellyfin-b"}, {"bbbb", "aaaa"}, {"navigation:", "      - id: extra\n        image: " + s.Image + "\nnavigation:"}} {
		assertDenied([]byte(strings.Replace(string(raw), pair[0], pair[1], 1)), s, areas)
	}
	foreign := s
	foreign.Image = strings.Replace(s.Image, "ghcr.io/jellyfin/jellyfin", "ghcr.io/jellyfin/other", 1)
	assertDenied([]byte(strings.Replace(string(raw), s.Image, foreign.Image, 1)), foreign, areas)
	for _, id := range []g.AreaID{{}, {9}, areas[0].Source} {
		bad := s
		bad.Library = id
		assertDenied(raw, bad, areas)
	}
	assertDenied(raw, s, areas[:2])
	for _, change := range []func(*g.ServiceArea){
		func(a *g.ServiceArea) { a.Source = areas[0].Source },
		func(a *g.ServiceArea) { a.Generation[0]++ },
		func(a *g.ServiceArea) { a.Service = "../jellyfin" },
		func(a *g.ServiceArea) { a.App = "jellyfin-b" },
		func(a *g.ServiceArea) { a.Role = g.Data },
	} {
		copy := slices.Clone(areas)
		change(&copy[1])
		assertDenied(raw, s, copy)
	}
}

func TestJellyfinOfflineLifecycle(t *testing.T) {
	roots := g.DataRoots{AppData: "/fixture/apps", Shared: "/fixture/shared", Family: "/fixture/family", Local: true}
	var rows []registry.Application
	makePlan := func(app string, seed byte) (r.JellyfinPlan, g.Member) {
		raw, s, areas := jellyfinFixture(t, app, seed)
		p, err := r.PlanJellyfin(raw, s, areas)
		if err != nil {
			t.Fatal(err)
		}
		row := registry.Application{UpdatedAt: time.Unix(500, 0), DataPath: roots.AppData + "/" + app, Digest: s.Instance.Digest, Grants: []string{"storage.app-data"}}
		row.Manifest.Metadata.ID = app
		row.Manifest.Metadata.Version = s.Instance.Version
		row.Manifest.Runtime.Type = g.GroupCandidateType
		row.Manifest.Permissions = []string{"storage.app-data"}
		rows = append(rows, row)
		clear(areas)
		clear(raw)
		return p, g.Member{Instance: s.Instance, Service: "jellyfin"}
	}
	p, m := makePlan("jellyfin-a", 1)
	peer, b := makePlan("jellyfin-b", 2)
	data := p.Data()
	id, err := data.CheckPlacement(roots, rows)
	if err != nil {
		t.Fatal(err)
	}
	other, err := peer.Data().CheckPlacement(roots, rows)
	if err != nil || id.CheckDisjoint(other) != nil || data.Volumes(b) != nil {
		t.Fatal("cross-app mapping")
	}
	if _, err := p.Begin(g.StartGroup, b, id); err == nil {
		t.Fatal("foreign attempt")
	}
	if _, ok := p.Probe(b); ok {
		t.Fatal("foreign probe")
	}
	if probe, ok := p.Probe(m); !ok || probe != (r.JellyfinProbe{Port: 8096, Method: "GET", Path: "/health", Status: 200}) {
		t.Fatal("probe mismatch")
	}
	config, cache, media := g.AreaID{1, 1}, g.AreaID{1, 2}, g.AreaID{1, 3}
	attached := []g.DataVolume{
		{Source: config, Target: "/config", Role: g.Config, Access: g.ReadWrite},
		{Source: cache, Target: "/cache", Role: g.Cache, Access: g.ReadWrite},
		{Source: media, Target: "/media", Role: g.Media, Access: g.ReadOnly},
	}
	contents := map[g.AreaID]string{config: "settings", cache: "temporary", media: "original", {2, 1}: "peer"}
	o := g.DataObservation{Revision: rows[0].Snapshot(), IsolationVerified: true, Retained: []g.AreaID{config, cache, media}, Attached: []g.DataVolume{}, State: g.ServiceObservation{Execution: g.ExecutionAbsent}}
	sample := func(o g.DataObservation) map[g.Member]g.DataObservation { return map[g.Member]g.DataObservation{m: o} }
	drive := func(intent g.Intent) {
		t.Helper()
		attempt, err := p.Begin(intent, m, id)
		if err != nil {
			t.Fatal(err)
		}
		for range 4 {
			step := attempt.Advance(roots, rows, sample(o))
			switch step.Action {
			case "create":
				o.Attached = slices.Clone(attached)
				o.State = g.ServiceObservation{Execution: g.ExecutionStopped}
			case "start":
				if contents[config] != "settings" || contents[media] != "original" || contents[g.AreaID{2, 1}] != "peer" {
					t.Fatal("lost or crossed sentinel")
				}
				o.State = g.ServiceObservation{Execution: g.ExecutionRunning, Health: g.HealthReady}
			case "stop":
				o.State = g.ServiceObservation{Execution: g.ExecutionStopped}
			case "remove":
				o.State = g.ServiceObservation{Execution: g.ExecutionAbsent}
				o.Attached = []g.DataVolume{}
				contents[cache] = ""
			case "done":
				return
			default:
				t.Fatal(step.Action)
			}
		}
		t.Fatal("attempt did not converge")
	}
	drive(g.StartGroup)
	for _, change := range []func(*g.DataObservation){
		func(a *g.DataObservation) { a.Attached[2].Access = g.ReadWrite },
		func(a *g.DataObservation) { a.Attached[0].Target = "/config/../media" },
		func(a *g.DataObservation) { a.Attached[1].Source = config },
		func(a *g.DataObservation) { a.IsolationVerified = false },
		func(a *g.DataObservation) { a.Revision = "stale" },
	} {
		bad := o
		bad.Attached = slices.Clone(o.Attached)
		change(&bad)
		a, err := p.Begin(g.StartGroup, m, id)
		if err != nil {
			t.Fatal(err)
		}
		if a.Advance(roots, rows, sample(bad)).Action != "blocked" || a.Advance(roots, rows, sample(o)).Action != "blocked" {
			t.Fatal("unsafe observation accepted")
		}
	}
	a, err := p.Begin(g.StartGroup, m, other)
	if err != nil || a.Advance(roots, rows, sample(o)).Action != "blocked" {
		t.Fatal("foreign retained identity")
	}
	a, err = p.Begin(g.StartGroup, m, id)
	if err != nil || a.Advance(roots, rows, map[g.Member]g.DataObservation{b: o}).Action != "blocked" {
		t.Fatal("foreign observation")
	}
	drive(g.StopGroup)
	drive(g.StartGroup)
	drive(g.StopGroup)
	drive(g.RemoveGroup)
	drive(g.StartGroup)
	if contents[cache] != "" {
		t.Fatal("cache coupled to config")
	}
	view := p.Preview()
	want := r.ProjectCandidate("", "", nil)
	want.Package = r.ReviewCandidate
	if view.Review != want || view.ConfigPolicy != "retain-rw" || view.CachePolicy != "disposable-rw" || view.LibraryPolicy != "selected-ro" || view.Login != "upstream" {
		t.Fatal("misleading preview")
	}
	encoded, err := json.Marshal(view)
	if err != nil || strings.ContainsAny(string(encoded), "/[") || strings.Contains(string(encoded), m.Instance.Digest) {
		t.Fatal("internal details exposed")
	}
}

// #229 reviewed only the linux/amd64 metadata. The package stays synthetic.
func TestJellyfinMetadataPin(t *testing.T) {
	const pin = "ghcr.io/jellyfin/jellyfin@sha256:7da5184caa38c553f219f6772476540081f392a68049e2b68c923f6daf877f8e"
	raw, selection, areas := jellyfinFixture(t, "jellyfin-a", 1)
	check := func(image string, allowed bool) {
		t.Helper()
		declaration := []byte(strings.Replace(string(raw), selection.Image, image, 1))
		expected := selection
		expected.Image = image
		p, err := r.PlanJellyfin(declaration, expected, areas)
		if allowed {
			if err != nil || p.Preview().Review.Package != r.ReviewCandidate || p.Preview().Review.Production != r.ReviewBlocked {
				t.Error("expected GHCR candidate only")
			}
		} else if err == nil {
			t.Errorf("accepted alternate repository %s", image)
		}
	}
	check(pin, true)
	for _, registry := range []string{"", "docker.io/", "registry.example.invalid/"} {
		check(registry+strings.TrimPrefix(pin, "ghcr.io/"), false)
	}
}
