//go:build linux

package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"usecloudos/backend/internal/supplychain"
)

func TestCompareReports(t *testing.T) {
	id, s, g := reports(t)
	dir := t.TempDir()
	// Recommit mutations so parser and cross-pair checks run after byte validation.
	pair := func(name string, inventory, scan []byte) map[string]string {
		opts := map[string]string{}
		for flag, data := range map[string][]byte{"sbom": inventory, "scan": scan} {
			path := filepath.Join(dir, "private-marker-"+name+flag)
			if err := os.WriteFile(path, data, 0600); err != nil {
				t.Fatal(err)
			}
			opts["--"+flag] = path
			opts["--expected-"+flag] = fmt.Sprintf("sha256:%x", sha256.Sum256(data))
		}
		return opts
	}
	before := pair("first", s, g)
	now := time.Date(2026, 2, 6, 0, 0, 1, 0, time.UTC)
	replace := func(data []byte, old, new string) []byte {
		if !bytes.Contains(data, []byte(old)) {
			t.Fatal("mutation not applied")
		}
		return bytes.ReplaceAll(data, []byte(old), []byte(new))
	}
	changeBoth := func(old, new string) map[string]string {
		return pair("second", replace(s, old, new), replace(g, old, new))
	}
	afterS := replace(s, "4444444444444444", "5555555555555555")
	afterG := strings.NewReplacer("High", "Low", "not-fixed", "unknown", "CVE-2099-0002", "CVE-2099-0005", "2026-02-01T00:00:00Z", "2026-02-01T00:30:00Z").Replace(string(g))
	after := pair("second", afterS, []byte(afterG))
	result := compareReports(t.Context(), id, before, after, now)
	var view struct {
		Changes       changes
		Before, After struct {
			Freshness, Binding, Origin string
			Incomplete                 bool
		}
		DatabaseBuildOrder string
	}
	want := changes{PackagesAdded: 1, PackagesMissing: 1, PackagesRetained: 3, Added: 1, Missing: 1, Changed: 2, Unchanged: 2, Severity: map[string]int{"high->low": 1}, Fix: map[string]int{"not-fixed->unknown": 1}}
	if json.Unmarshal(result, &view) != nil || !reflect.DeepEqual(view.Changes, want) || view.DatabaseBuildOrder != "later" || view.Before.Freshness != "stale" || view.After.Freshness != "fresh" || !view.After.Incomplete || view.Before.Binding != "imported_unverified" || view.After.Origin != "unproven" {
		t.Fatal("comparison semantics", view)
	}
	for _, marker := range []string{"CVE-", "REDACT-ME", "private-marker", "debian:", dir, "example", sbomPin, scanPin} {
		if bytes.Contains(result, []byte(marker)) {
			t.Fatal("leaked report data")
		}
	}
	reverse := compareReports(t.Context(), id, after, before, now)
	if json.Unmarshal(reverse, &view) != nil || view.DatabaseBuildOrder != "earlier" || view.Changes.Severity["low->high"] != 1 {
		t.Fatal("reverse direction")
	}
	reorder := func(data []byte, key string) []byte {
		var doc map[string]any
		if json.Unmarshal(data, &doc) != nil {
			t.Fatal("fixture")
		}
		slices.Reverse(doc[key].([]any))
		raw, err := json.Marshal(doc)
		if err != nil {
			t.Fatal(err)
		}
		return raw
	}
	shuffled := pair("second", reorder(afterS, "artifacts"), reorder([]byte(afterG), "matches"))
	if !bytes.Equal(result, compareReports(t.Context(), id, before, shuffled, now)) {
		t.Fatal("order-dependent")
	}
	offset := pair("second", s, replace(g, "2026-02-01T00:00:00Z", "2026-02-01T01:00:00+01:00"))
	if !bytes.Equal(compareReports(t.Context(), id, before, before, now), compareReports(t.Context(), id, before, offset, now)) {
		t.Fatal("UTC normalization")
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if compareReports(ctx, id, before, before, now) != nil {
		t.Fatal("cancelled")
	}
	reject := func(label string, bad map[string]string) {
		t.Helper()
		if compareReports(t.Context(), id, before, bad, now) != nil || compareReports(t.Context(), id, bad, before, now) != nil {
			t.Fatal(label)
		}
	}
	reject("manifest", changeBoth(id.ManifestDigest, "sha256:"+strings.Repeat("e", 64)))
	reject("image ID", changeBoth(strings.Repeat("b", 64), strings.Repeat("d", 64)))
	reject("media", changeBoth("application/vnd.oci.image.manifest.v1+json", "application/vnd.docker.distribution.manifest.v2+json"))
	reject("platform", changeBoth("amd64", "arm64"))
	reject("reused package ID", changeBoth("example", "different"))
	reject("duplicate package", pair("second", replace(s, "4444444444444444", "1111111111111111"), g))
	reject("duplicate advisory", pair("second", s, replace(g, "CVE-2099-0002", "CVE-2099-0001")))
	reject("empty namespace", pair("second", s, replace(g, "debian:distro:debian:13", "")))
	for _, stamp := range []string{"", "invalid", "2026-02-01T02:00:00Z", "2099-01-01T00:00:00Z"} {
		reject("database date", pair("second", s, replace(g, "2026-02-01T00:00:00Z", stamp)))
	}
	reject("duplicate key", pair("second", s, replace(g, `"matches":`, `"matches": [], "matches":`)))
	reject("truncated", pair("second", s, g[:len(g)/2]))
	reject("oversized", pair("second", s, make([]byte, supplychain.MaxBytes+1)))
}

func TestObservationTransitions(t *testing.T) {
	id, s, g := reports(t)
	a, err := normalizeSupply(id, sbomPin, scanPin, s, g, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	b := a
	b.Findings = slices.Clone(a.Findings)
	b.Findings[0].Ignored = true
	b.Findings[0].Severity = "low"
	b.Findings[0].Fix = "unknown"
	b.Findings[1].Namespace = "different"
	b.Findings[4].Ignored = false
	d, ok := observations(a, b)
	if !ok || d.Changed != 2 || d.Unchanged != 2 || d.Added != 1 || d.Missing != 1 || d.NewlyIgnored != 1 || d.NewlyActive != 1 || d.Severity["high->low"] != 1 || d.Fix["fixed->unknown"] != 1 {
		t.Fatal(d)
	}
}

func TestCompareExpiredDeadline(t *testing.T) {
	ctx, cancel := context.WithDeadline(t.Context(), time.Unix(1, 0))
	defer cancel()
	done := make(chan []byte, 1)
	var out bytes.Buffer
	for _, ready := range []bool{false, true} {
		if ready {
			done <- []byte("late comparison")
		}
		if err := writeComparison(ctx, done, &out); err != errCompareTimeout || out.Len() != 0 {
			t.Fatal("expired result disclosed")
		}
	}
}
