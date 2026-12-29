package platform

import (
	"context"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"usecloudos/backend/internal/apppackage/upstreamlock"
)

// One immutable synthetic record. Never retains scanner input. A new pointer
// on each replacement invalidates outstanding reads even for identical values.
type fixtureSupply struct {
	record atomic.Pointer[supplySnapshot]
	during func()
}

func (f *fixtureSupply) lookup(ctx context.Context, id imageSubject) (supplySnapshot, func() bool) {
	p := f.record.Load()
	if p == nil || ctx.Err() != nil || p.composition != id {
		return supplySnapshot{}, nil
	}
	if f.during != nil {
		f.during()
	}
	return *p, func() bool { return f.record.Load() == p }
}

func supplySample(id imageSubject, now time.Time) supplySnapshot {
	// Standalone synthetic fixture with a separately stipulated test observation.
	digest := "sha256:" + strings.Repeat("a", 64)
	return supplySnapshot{composition: id, scan: id, sbomDigest: digest, scanSBOMDigest: "sha256:" + strings.Repeat("a", 64),
		report: supplyReport{ObservedAt: now.Add(-time.Minute), DatabaseBuiltAt: now.Add(-time.Hour), PackageCount: 31, MatchCount: 2, Severity: severityCounts{High: 1, Unknown: 1}, Fix: fixCounts{Fixed: 1, Unknown: 1}}}
}

func TestSupplyLeaf(t *testing.T) {
	j, _ := upstreamlock.JellyfinSnapshot()
	s, _ := upstreamlock.SyncthingSnapshot()
	p, _ := upstreamlock.PaperlessSnapshot()
	for _, tc := range []struct{ app, service, leaf, index string }{
		{"jellyfin", "main", j.ManifestDigest, j.IndexDigest},
		{"syncthing", "main", s.ManifestDigest, s.IndexDigest},
		{"paperless", "db", p.DB.ManifestDigest, p.DB.IndexDigest},
		{"paperless", "broker", p.Broker.ManifestDigest, p.Broker.IndexDigest},
		{"paperless", "webserver", p.Webserver.ManifestDigest, p.Webserver.IndexDigest},
	} {
		id, ok := candidateImage(tc.app, tc.service)
		if !ok || id.ManifestDigest != tc.leaf || id.ManifestDigest == tc.index || id.Platform != "linux/amd64" || id.Service != tc.service || id.App != tc.app || len(id.Revision) != 40 || !evidenceDigest.MatchString(id.ManifestDigest) {
			t.Fatal(tc)
		}
		now := time.Now()
		x := supplySample(id, now)
		x.scan.ManifestDigest = tc.index
		if x.view(id, now).Report != nil {
			t.Fatal("accepted index")
		}
	}
	for _, pair := range [][2]string{{"syncthing", "db"}, {"paperless", "main"}, {"unknown", "main"}} {
		if _, ok := candidateImage(pair[0], pair[1]); ok {
			t.Fatal(pair)
		}
	}
}

func TestSupplyProjection(t *testing.T) {
	now := time.Now()
	id, _ := candidateImage("syncthing", "main")
	for name, change := range map[string]func(*supplySnapshot){
		"app":              func(s *supplySnapshot) { s.composition.App = "other" },
		"service":          func(s *supplySnapshot) { s.scan.Service = "broker" },
		"release":          func(s *supplySnapshot) { s.scan.Version = "2.2.0" },
		"revision":         func(s *supplySnapshot) { s.scan.Revision = strings.Repeat("a", 40) },
		"platform":         func(s *supplySnapshot) { s.composition.Platform = "linux/arm64" },
		"archive":          func(s *supplySnapshot) { s.composition.ManifestDigest = strings.Repeat("b", 64) },
		"missing hash":     func(s *supplySnapshot) { s.scanSBOMDigest = "" },
		"unlinked":         func(s *supplySnapshot) { s.sbomDigest = "sha256:" + strings.Repeat("f", 64) },
		"invalid hashes":   func(s *supplySnapshot) { s.sbomDigest = "private"; s.scanSBOMDigest = "private" },
		"unknown database": func(s *supplySnapshot) { s.report.DatabaseBuiltAt = time.Time{} },
		"clock reversal":   func(s *supplySnapshot) { s.report.DatabaseBuiltAt = now },
		"future":           func(s *supplySnapshot) { s.report.ObservedAt = now.Add(time.Second) },
		"no observation":   func(s *supplySnapshot) { s.report.ObservedAt = time.Time{} },
		"negative":         func(s *supplySnapshot) { s.report.Fix.Unknown = -1; s.report.Fix.Fixed = 3 },
		"overflow":         func(s *supplySnapshot) { s.report.Severity.High = int(^uint(0) >> 1) },
		"limit":            func(s *supplySnapshot) { s.report.PackageCount = 100001 },
		"total":            func(s *supplySnapshot) { s.report.MatchCount = 3 },
	} {
		t.Run(name, func(t *testing.T) {
			s := supplySample(id, now)
			change(&s)
			v := s.view(id, now)
			if v.Report != nil || v.Status != "unknown" || v.Origin != "unproven" {
				t.Fatal(v)
			}
		})
	}
	s := supplySample(id, now)
	s.report.Incomplete = true
	v := s.view(id, now.Add(121*time.Hour))
	if v.Status != "stale" || v.Report == nil || !v.Report.Incomplete || v.SBOMLink != "matched" {
		t.Fatal(v)
	}
	s.report = supplyReport{ObservedAt: now, DatabaseBuiltAt: now}
	v = s.view(id, now)
	if v.Status != "available" || v.Report == nil || !v.Report.Incomplete || v.Origin != "unproven" {
		t.Fatal(v)
	}
}
