package supplychain_test

import (
	"bytes"
	"crypto/sha256"
	_ "embed"
	"encoding/json/v2"
	"fmt"
	"reflect"
	"strings"
	"testing"
	"time"

	sc "usecloudos/backend/internal/supplychain"
)

//go:embed testdata/syft.json
var sbom []byte

//go:embed testdata/grype.json
var scan []byte

var now = time.Date(2026, 2, 6, 0, 0, 0, 0, time.UTC)

func expected(s, g []byte) sc.Expectation {
	return sc.Expectation{ManifestDigest: "sha256:" + strings.Repeat("a", 64), Platform: "linux/amd64", SBOMDigest: fmt.Sprintf("sha256:%x", sha256.Sum256(s)), ScanDigest: fmt.Sprintf("sha256:%x", sha256.Sum256(g))}
}

func TestProjection(t *testing.T) {
	e := expected(sbom, scan)
	r, err := sc.Normalize(sbom, scan, e, now)
	if err != nil {
		t.Fatal(err)
	}
	if r.Expectation != e || r.Binding != "imported_unverified" || !r.Incomplete || r.Freshness != sc.Fresh || r.DatabaseBuilt == nil || now.Sub(*r.DatabaseBuilt) != 120*time.Hour {
		t.Fatal("wrong identity or coverage")
	}
	if r.PackageCount != 4 || r.MatchCount != 4 || r.IgnoredCount != 1 || r.UnmatchedCount != 1 || len(r.Findings) != 5 || len(r.Packages) != 4 || !r.Findings[4].Ignored || r.Findings[0].PackageID == r.Findings[1].PackageID || r.Findings[0].Advisory != r.Findings[1].Advisory {
		t.Fatal("incorrect grouping")
	}
	if !reflect.DeepEqual(r.SeverityCounts, map[string]int{"critical": 1, "high": 1, "medium": 0, "low": 1, "negligible": 0, "unknown": 1}) || !reflect.DeepEqual(r.FixCounts, map[string]int{"fixed": 1, "not-fixed": 1, "wont-fix": 1, "unknown": 1}) {
		t.Fatal("incorrect counts")
	}
	b, err := json.Marshal(r)
	if err != nil {
		t.Fatal(err)
	}
	for _, secret := range []string{"REDACT-ME", "password", "configuration", "https:", "descriptor", "appliedIgnoreRules", "path", "config"} {
		if bytes.Contains(b, []byte(secret)) {
			t.Fatal("unexpected raw metadata")
		}
	}
}

func replace(t *testing.T, b []byte, old, new string) []byte {
	t.Helper()
	if !bytes.Contains(b, []byte(old)) {
		t.Fatal("missing mutation target", old)
	}
	return bytes.Replace(b, []byte(old), []byte(new), 1)
}
func reject(t *testing.T, s, g []byte, e sc.Expectation, want error) {
	t.Helper()
	r, err := sc.Normalize(s, g, e, now)
	if err != want || !reflect.DeepEqual(r, sc.Report{}) {
		t.Fatalf("expected closed rejection %v, got %v", want, err)
	}
}
func TestCommitments(t *testing.T) {
	e := expected(sbom, scan)
	reject(t, append(bytes.Clone(sbom), ' '), scan, e, sc.ErrMismatch)
	reject(t, sbom, append(bytes.Clone(scan), ' '), e, sc.ErrMismatch)
	e.Platform = "linux/arm64"
	reject(t, sbom, scan, e, sc.ErrMismatch)
	e.Platform = "linux/amd64"
	e.ManifestDigest = "sha256:" + strings.Repeat("b", 64)
	reject(t, sbom, scan, e, sc.ErrMismatch)
	e.ManifestDigest = ""
	reject(t, sbom, scan, e, sc.ErrMismatch)
}
func TestMutationsWithRecomputedDigests(t *testing.T) {
	for _, tc := range []struct {
		name     string
		syft     bool
		old, new string
		want     error
	}{
		{"syft version", true, "1.58.0", "1.57.0", sc.ErrUnsupported},
		{"schema", true, "16.1.13", "16.1.12", sc.ErrUnsupported},
		{"grype version", false, "0.124.0", "0.123.0", sc.ErrUnsupported},
		{"directory", true, `"image"`, `"directory"`, sc.ErrUnsupported},
		{"ambiguous", false, `"image"`, `"sbom-file"`, sc.ErrUnsupported},
		{"platform", false, "amd64", "arm64", sc.ErrMismatch},
		{"variant", true, `"architecture":`, `"architectureVariant":"v2","architecture":`, sc.ErrMismatch},
		{"manifest", false, strings.Repeat("a", 64), strings.Repeat("d", 64), sc.ErrMismatch},
		{"image ID", true, strings.Repeat("b", 64), strings.Repeat("c", 64), sc.ErrMismatch},
		{"index", true, "image.manifest", "image.index", sc.ErrMismatch},
		{"source alias", true, `"source":`, `"Source":{},"source":`, sc.ErrInvalid},
		{"partial", false, `"matches":`, `"partial":true,"matches":`, sc.ErrInvalid},
		{"truncated", true, `"artifacts":`, `"truncated":true,"artifacts":`, sc.ErrInvalid},
		{"duplicate nested", false, `"password":`, `"pass\u0077ord":0,"password":`, sc.ErrInvalid},
		{"duplicate id", true, strings.Repeat("2", 16), strings.Repeat("1", 16), sc.ErrInvalid},
		{"duplicate match", false, "CVE-2099-0002", "CVE-2099-0001", sc.ErrInvalid},
		{"unmatched artifact", false, strings.Repeat("1", 16), strings.Repeat("9", 16), sc.ErrMismatch},
		{"package version", false, `"1.1"`, `"1.0"`, sc.ErrMismatch},
		{"path", true, `"example"`, `"/REDACT-ME"`, sc.ErrInvalid},
		{"external URL", false, "CVE-2099-0001", "https://REDACT-ME", sc.ErrInvalid},
		{"fix", false, `"fixed"`, `"patched"`, sc.ErrInvalid},
		{"severity", false, "Critical", "Emergency", sc.ErrUnsupported},
		{"ignored", false, "appliedIgnoreRules", "matchDetails", sc.ErrInvalid},
		{"db invalid", false, `"valid": true`, `"valid": false`, sc.ErrInvalid},
		{"db error", false, `"valid": true`, `"valid":true,"error":"REDACT-ME"`, sc.ErrInvalid},
		{"future", false, "2026-02-01T01", "2026-02-07T01", sc.ErrInvalid},
		{"after scan", false, "2026-02-01T00", "2026-02-02T00", sc.ErrInvalid},
		{"invalid offset", false, "00:00:00Z", "00:00:00+24:00", sc.ErrInvalid},
		{"deep", false, `"password": "REDACT-ME"`, `"password":` + strings.Repeat("[", 50) + "0" + strings.Repeat("]", 50), sc.ErrLimit},
	} {
		t.Run(tc.name, func(t *testing.T) {
			s, g := sbom, scan
			if tc.syft {
				s = replace(t, s, tc.old, tc.new)
			} else {
				g = replace(t, g, tc.old, tc.new)
			}
			reject(t, s, g, expected(s, g), tc.want)
		})
	}
}

func edit(t *testing.T, raw []byte, fn func(map[string]any)) []byte {
	t.Helper()
	var v map[string]any
	if err := json.Unmarshal(raw, &v); err != nil {
		t.Fatal(err)
	}
	fn(v)
	b, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	return b
}
func TestUnknownAndStale(t *testing.T) {
	g := edit(t, scan, func(v map[string]any) {
		delete(v["descriptor"].(map[string]any), "db")
		delete(v, "ignoredMatches")
		v["matches"] = []any{}
	})
	r, err := sc.Normalize(sbom, g, expected(sbom, g), now)
	if err != nil || r.Freshness != sc.Unknown || r.DatabaseBuilt != nil || r.MatchCount != 0 || r.UnmatchedCount != 4 || !r.Incomplete {
		t.Fatal(err, r)
	}
	r, err = sc.Normalize(sbom, scan, expected(sbom, scan), now.Add(time.Nanosecond))
	if err != nil || r.Freshness != sc.Stale || r.DatabaseBuilt == nil {
		t.Fatal(err, r)
	}
}
func TestLimitsAndStructure(t *testing.T) {
	maxed := append(bytes.Clone(sbom), bytes.Repeat([]byte(" "), sc.MaxBytes-len(sbom))...)
	if _, err := sc.Normalize(maxed, scan, expected(maxed, scan), now); err != nil {
		t.Fatal(err)
	}
	over := append(maxed, ' ')
	reject(t, over, scan, sc.Expectation{}, sc.ErrLimit)
	reject(t, sbom, over, sc.Expectation{}, sc.ErrLimit)
	for _, s := range [][]byte{nil, []byte("null"), sbom[:len(sbom)-8], append(bytes.Clone(sbom), '0'), bytes.Replace(sbom, []byte("example"), []byte{255}, 1)} {
		reject(t, s, scan, expected(s, scan), sc.ErrInvalid)
	}
	for _, n := range []int{sc.MaxPackages, sc.MaxPackages + 1} {
		s := edit(t, sbom, func(v map[string]any) {
			list := v["artifacts"].([]any)
			for len(list) < n {
				copy := map[string]any{}
				for k, x := range list[0].(map[string]any) {
					copy[k] = x
				}
				copy["id"] = fmt.Sprintf("%016x", len(list))
				list = append(list, copy)
			}
			v["artifacts"] = list
		})
		if n > sc.MaxPackages {
			reject(t, s, scan, expected(s, scan), sc.ErrLimit)
		} else if r, err := sc.Normalize(s, scan, expected(s, scan), now); err != nil || r.PackageCount != n {
			t.Fatal(err)
		}
	}
	g := edit(t, scan, func(v map[string]any) { v["matches"] = make([]any, sc.MaxFindings) })
	reject(t, sbom, g, expected(sbom, g), sc.ErrLimit)
	for _, g := range [][]byte{
		edit(t, scan, func(v map[string]any) { v["matches"] = nil }),
		edit(t, scan, func(v map[string]any) { delete(v, "matches") }),
		edit(t, scan, func(v map[string]any) {
			row := v["ignoredMatches"].([]any)[0].(map[string]any)
			row["artifact"] = v["matches"].([]any)[0].(map[string]any)["artifact"]
			row["vulnerability"] = v["matches"].([]any)[0].(map[string]any)["vulnerability"]
		}),
	} {
		reject(t, sbom, g, expected(sbom, g), sc.ErrInvalid)
	}
}

func FuzzNormalize(f *testing.F) {
	f.Add(sbom, scan)
	f.Add([]byte("{"), scan)
	f.Add(sbom, []byte("{}"))
	f.Fuzz(func(t *testing.T, s, g []byte) {
		e := expected(s, g)
		r, err := sc.Normalize(s, g, e, now)
		if err != nil {
			if !reflect.DeepEqual(r, sc.Report{}) || err != sc.ErrInvalid && err != sc.ErrMismatch && err != sc.ErrLimit && err != sc.ErrUnsupported {
				t.Fatal("partial output or unsafe error")
			}
		} else if r.Expectation != e || !r.Incomplete || r.Binding != "imported_unverified" || len(r.Findings) > sc.MaxFindings || len(r.Packages) > sc.MaxPackages {
			t.Fatal("unsafe projection")
		}
	})
}

func TestPinnedEmptyState(t *testing.T) {
	g := replace(t, scan, `"state": "unknown"`, `"state": ""`)
	r, err := sc.Normalize(sbom, g, expected(sbom, g), now)
	if err != nil || r.FixCounts["unknown"] != 1 {
		t.Fatal(err)
	}
	for _, broken := range [][]byte{
		replace(t, scan, `"state": "fixed"`, `"state": "wont-fix"`),
		replace(t, scan, `"state": "fixed"`, `"state": null`),
		replace(t, scan, `"2.0"`, `""`),
	} {
		reject(t, sbom, broken, expected(sbom, broken), sc.ErrInvalid)
	}
}

func TestScanTimestamp(t *testing.T) {
	offset := replace(t, scan, "2026-02-01T01:00:00Z", "2026-02-01T02:00:00+01:00")
	r, err := sc.Normalize(sbom, offset, expected(sbom, offset), now)
	want := time.Date(2026, 2, 1, 1, 0, 0, 0, time.UTC)
	if err != nil || r.ScanTimestamp == nil || *r.ScanTimestamp != want {
		t.Fatal("missing normalized scan time", err)
	}
	raw, err := json.Marshal(r)
	if err != nil || bytes.Contains(raw, []byte(want.Format(time.RFC3339))) {
		t.Fatal("internal timestamp exposed")
	}
	absent := replace(t, scan, `"timestamp": "2026-02-01T01:00:00Z",`, "")
	r, err = sc.Normalize(sbom, absent, expected(sbom, absent), now)
	if err != nil || r.ScanTimestamp != nil {
		t.Fatal("invented timestamp", err)
	}
}
