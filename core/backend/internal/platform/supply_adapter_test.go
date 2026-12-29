package platform

import (
	"bytes"
	"encoding/json"
	"io"
	"os"
	"strings"
	"testing"
	"time"

	"usecloudos/backend/internal/supplychain"
)

// Precommitted hashes for the synthetic documents with the Syncthing leaf
// substituted. These are not reports about the actual application.
const (
	fixtureSBOM    = "sha256:55913d370877479fa9c0c7be6b04f223abf26475975babbe6ef363a8755eda88"
	fixtureScan    = "sha256:713bf6eb8fb16b35d0f92db5f59cb3482c6ede82e83a45d78a945a3828f83e7c"
	fixtureIgnored = "sha256:334ffbc0ca67824fc15946612f2ce9f65d597355753da9d1fbcc6a168bc48e88"
	fixtureUndated = "sha256:2fec48ea2dfff1108f887f2a293e54127752040dea42887942026eb380ff762a"
)

func parsedFixture(t *testing.T, scanPin string) (imageSubject, supplychain.Report, scanObservation) {
	t.Helper()
	id, ok := candidateImage("syncthing", "main")
	if !ok {
		t.Fatal("missing leaf")
	}
	read := func(path string) []byte {
		f, err := os.Open(path)
		if err != nil {
			t.Fatal(err)
		}
		defer f.Close()
		b, err := io.ReadAll(io.LimitReader(f, supplychain.MaxBytes+1))
		if err != nil || len(b) > supplychain.MaxBytes {
			t.Fatal("fixture unavailable")
		}
		return bytes.ReplaceAll(b, []byte("sha256:"+strings.Repeat("a", 64)), []byte(id.ManifestDigest))
	}
	sbom := read("../supplychain/testdata/syft.json")
	scan := read("../supplychain/testdata/grype.json")
	switch scanPin {
	case fixtureIgnored:
		_, tail, ok := bytes.Cut(scan, []byte(`"ignoredMatches"`))
		if !ok {
			t.Fatal("missing ignored matches")
		}
		scan = append([]byte("{\n  \"matches\": [],\n  \"ignoredMatches\""), tail...)
	case fixtureUndated:
		scan = bytes.Replace(scan, []byte("        \"built\": \"2026-02-01T00:00:00Z\",\n"), nil, 1)
	}
	expected := supplychain.Expectation{ManifestDigest: id.ManifestDigest, Platform: id.Platform, SBOMDigest: fixtureSBOM, ScanDigest: scanPin}
	observed := time.Date(2026, 2, 1, 2, 0, 0, 0, time.UTC)
	r, err := supplychain.Normalize(sbom, scan, expected, observed)
	if err != nil {
		t.Fatal(err)
	}
	// Explicitly fictional independent receipt. Neither image JSON nor
	// Normalize supplies evidence of which bytes were consumed.
	receipt := scanObservation{subject: id, observedAt: observed, scanDigest: scanPin,
		consumedSBOM: "sha256:55913d370877479fa9c0c7be6b04f223abf26475975babbe6ef363a8755eda88"}
	return id, r, receipt
}

func TestSupplyAdapter(t *testing.T) {
	id, r, o := parsedFixture(t, fixtureScan)
	s := projectSupply(id, r, o)
	boundary := time.Date(2026, 2, 6, 0, 0, 0, 0, time.UTC)
	v := s.view(id, boundary)
	if v.Status != "available" || v.Origin != "unproven" || v.SBOMLink != "matched" || v.Report == nil || !v.Report.Incomplete ||
		v.Report.ObservedAt != o.observedAt || v.Report.PackageCount != 4 || v.Report.MatchCount != 4 ||
		v.Report.Severity != (severityCounts{Critical: 1, High: 1, Low: 1, Unknown: 1}) || v.Report.Fix != (fixCounts{1, 1, 1, 1}) {
		t.Fatal(v)
	}
	if s.view(id, boundary.Add(time.Nanosecond)).Status != "stale" {
		t.Fatal("stale boundary")
	}
	b, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	for _, secret := range []string{"REDACT-ME", "password", "configuration", fixtureSBOM, fixtureScan, "ignoredMatches", "advisory", "packages", "findings"} {
		if bytes.Contains(b, []byte(secret)) {
			t.Fatal("nonaggregate field exposed")
		}
	}
	for _, pin := range []string{fixtureIgnored, fixtureUndated} {
		_, parsed, receipt := parsedFixture(t, pin)
		got := projectSupply(id, parsed, receipt).view(id, boundary)
		if pin == fixtureUndated {
			if got.Status != "unknown" || got.Report != nil {
				t.Fatal("missing database date")
			}
		} else if parsed.IgnoredCount != 1 || got.Report == nil || got.Report.MatchCount != 0 || !got.Report.Incomplete || got.Report.Severity != (severityCounts{}) || got.Report.Fix != (fixCounts{}) {
			t.Fatal("ignored counted as active")
		}
	}
	for name, mutate := range map[string]func(*scanObservation){
		"no independent pairing": func(a *scanObservation) { a.consumedSBOM = "" },
		"wrong pairing":          func(a *scanObservation) { a.consumedSBOM = fixtureScan },
		"other scan":             func(a *scanObservation) { a.scanDigest = fixtureIgnored },
		"unknown observation":    func(a *scanObservation) { a.observedAt = time.Time{} },
		"arm64":                  func(a *scanObservation) { a.subject.Platform = "linux/arm64" },
	} {
		t.Run(name, func(t *testing.T) {
			a := o
			mutate(&a)
			got := projectSupply(id, r, a).view(id, boundary)
			if got.Status != "unknown" || got.Report != nil || got.SBOMLink != "unknown" {
				t.Fatal(got)
			}
		})
	}
	for _, service := range []string{"webserver", "db", "broker"} {
		other, ok := candidateImage("paperless", service)
		if !ok {
			t.Fatal(service)
		}
		a := o
		a.subject = other
		if projectSupply(other, r, a).view(other, boundary).Report != nil {
			t.Fatal("foreign leaf", service)
		}
	}
}

func TestSupplyObservationOrder(t *testing.T) {
	id, r, receipt := parsedFixture(t, fixtureScan)
	now := receipt.observedAt
	scan := now.Add(-time.Hour)
	for name, at := range map[string]time.Time{"before scan": scan.Add(-30 * time.Minute), "future": now.Add(time.Nanosecond), "before database": scan.Add(-2 * time.Hour)} {
		t.Run(name, func(t *testing.T) {
			o := receipt
			o.observedAt = at
			v := projectSupply(id, r, o).view(id, now)
			if v.Status != "unknown" || v.SBOMLink != "unknown" || v.Report != nil {
				t.Fatalf("status=%s link=%s counts=%v", v.Status, v.SBOMLink, v.Report != nil)
			}
		})
	}
	_, undated, o := parsedFixture(t, fixtureUndated)
	v := projectSupply(id, undated, o).view(id, now)
	if v.Status != "unknown" || v.SBOMLink != "matched" || v.Report != nil {
		t.Fatal("valid receipt without DB date")
	}
	o.observedAt = scan.Add(-time.Nanosecond)
	if projectSupply(id, undated, o).view(id, now).SBOMLink != "unknown" {
		t.Error("missing database bypassed scan order")
	}
	r.DatabaseBuilt = &scan
	receipt.observedAt = scan
	s := projectSupply(id, r, receipt)
	for _, age := range []time.Duration{0, 120 * time.Hour, 120*time.Hour + time.Nanosecond} {
		v := s.view(id, scan.Add(age))
		want := "available"
		if age > 120*time.Hour {
			want = "stale"
		}
		if v.Status != want || v.SBOMLink != "matched" || v.Report == nil {
			t.Fatal("boundary", age, v)
		}
	}
}
