// Package supplychain compares two imported reports in memory. It cannot
// establish who produced either one, what Grype actually consumed, whether
// the scan covered every component, or whether installation is safe.
package supplychain

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"regexp"
	"time"
)

const (
	MaxBytes      = 8 << 20 // per input; callers must bound reads before allocation
	MaxPackages   = 4096
	MaxFindings   = 4096 // active plus ignored
	SyftVersion   = "1.58.0"
	SchemaVersion = "16.1.13"
	GrypeVersion  = "0.124.0"
)

var (
	ErrLimit       = errors.New("supplychain: input limit exceeded")
	ErrInvalid     = errors.New("supplychain: invalid or ambiguous report")
	ErrUnsupported = errors.New("supplychain: unsupported profile")
	ErrMismatch    = errors.New("supplychain: evidence mismatch")
)

// Expectation is supplied separately, never inferred from the reports.
// SBOMDigest and ScanDigest cover exact bytes including whitespace.
// A matching local envelope is a consistency check, not an attestation.
type Expectation struct {
	ManifestDigest string `json:"manifestDigest"`
	Platform       string `json:"platform"`
	SBOMDigest     string `json:"sbomDigest"`
	ScanDigest     string `json:"scanDigest"`
}

type Freshness string

const (
	Fresh   Freshness = "fresh"
	Stale   Freshness = "stale"
	Unknown Freshness = "unknown"
)

type Package struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Version string `json:"version"`
	Type    string `json:"type"`
}

type Finding struct {
	PackageID string `json:"packageId"`
	Advisory  string `json:"advisory"`
	Namespace string `json:"namespace"`
	Severity  string `json:"severity"`
	Fix       string `json:"fix"`
	Ignored   bool   `json:"ignored"`
}

// MatchCount and both histograms cover only active artifact/advisory
// pairs. UnmatchedCount counts artifacts in neither set. No count is a
// unique CVE count. Incomplete is always true for this imported profile.
type Report struct {
	Expectation
	SyftVersion    string         `json:"syftVersion"`
	SchemaVersion  string         `json:"schemaVersion"`
	GrypeVersion   string         `json:"grypeVersion"`
	Binding        string         `json:"binding"`
	Incomplete     bool           `json:"incomplete"`
	ScanTimestamp  *time.Time     `json:"-"` // Internal ordering evidence, never an independent observation.
	DatabaseBuilt  *time.Time     `json:"databaseBuilt,omitempty"`
	Freshness      Freshness      `json:"freshness"`
	PackageCount   int            `json:"packageCount"`
	MatchCount     int            `json:"matchCount"`
	IgnoredCount   int            `json:"ignoredCount"`
	UnmatchedCount int            `json:"unmatchedCount"`
	SeverityCounts map[string]int `json:"severityCounts"`
	FixCounts      map[string]int `json:"fixCounts"`
	Packages       []Package      `json:"packages"`
	Findings       []Finding      `json:"findings"`
}

var (
	digest     = regexp.MustCompile(`^sha256:[a-f0-9]{64}$`)
	artifactID = regexp.MustCompile(`^[a-f0-9]{16}$`)
	// Do not project paths, URL syntax, configuration or arbitrary prose.
	label     = regexp.MustCompile(`^[a-zA-Z0-9_+][a-zA-Z0-9_+.~-]{0,127}$`)
	version   = regexp.MustCompile(`^([0-9]+:)?[a-zA-Z0-9_+][a-zA-Z0-9_+.~-]{0,127}$`)
	namespace = regexp.MustCompile(`^[a-zA-Z0-9_][a-zA-Z0-9_.:+-]{0,127}$`)
)

func hash(raw []byte) string {
	sum := sha256.Sum256(raw)
	return "sha256:" + hex.EncodeToString(sum[:])
}

// Normalize returns the zero Report and a fixed error on every rejection.
// now is the caller's reference clock, never a timestamp from a document.
func Normalize(sbom, scan []byte, expected Expectation, now time.Time) (Report, error) {
	if len(sbom) > MaxBytes || len(scan) > MaxBytes {
		return Report{}, ErrLimit
	}
	if now.IsZero() || !digest.MatchString(expected.ManifestDigest) || expected.SBOMDigest != hash(sbom) || expected.ScanDigest != hash(scan) {
		return Report{}, ErrMismatch
	}
	var s syftDocument
	var g grypeDocument
	if err := decode(sbom, &s); err != nil {
		return Report{}, err
	}
	if err := decode(scan, &g); err != nil {
		return Report{}, err
	}
	if s.Descriptor.Name != "syft" || s.Descriptor.Version != SyftVersion || s.Schema.Version != SchemaVersion ||
		g.Descriptor.Name != "grype" || g.Descriptor.Version != GrypeVersion {
		return Report{}, ErrUnsupported
	}
	if s.Source.Type != "image" || g.Source.Type != "image" {
		return Report{}, ErrUnsupported
	}
	if !s.Source.Metadata.matches(expected) || s.Source.Metadata != g.Source.Target {
		return Report{}, ErrMismatch
	}
	if s.Artifacts == nil || s.Relationships == nil || g.Matches == nil || s.Source.ID == "" ||
		s.Source.Name != '"' || (!label.MatchString(s.Source.Version) && s.Source.Version != expected.ManifestDigest) || s.Distro != '{' || g.Distro != '{' ||
		s.Schema.URL != "https://raw.githubusercontent.com/anchore/syft/main/schema/json/schema-"+SchemaVersion+".json" {
		return Report{}, ErrInvalid
	}
	if len(s.Artifacts) > MaxPackages || len(g.Matches)+len(g.Ignored) > MaxFindings {
		return Report{}, ErrLimit
	}
	r := Report{
		Expectation: expected, SyftVersion: SyftVersion, SchemaVersion: SchemaVersion, GrypeVersion: GrypeVersion,
		Binding: "imported_unverified", Incomplete: true, Freshness: Unknown,
		PackageCount: len(s.Artifacts), MatchCount: len(g.Matches), IgnoredCount: len(g.Ignored),
		SeverityCounts: map[string]int{"critical": 0, "high": 0, "medium": 0, "low": 0, "negligible": 0, "unknown": 0},
		FixCounts:      map[string]int{"fixed": 0, "not-fixed": 0, "wont-fix": 0, "unknown": 0},
		Packages:       make([]Package, 0, len(s.Artifacts)), Findings: make([]Finding, 0, len(g.Matches)+len(g.Ignored)),
	}
	if err := r.dates(g.Descriptor, now); err != nil {
		return Report{}, err
	}
	if err := r.inventory(s.Artifacts, g); err != nil {
		return Report{}, err
	}
	return r, nil
}

func (r *Report) inventory(artifacts []artifact, g grypeDocument) error {
	byID := make(map[string]Package, len(artifacts))
	for _, a := range artifacts {
		p := a.Package
		if !artifactID.MatchString(p.ID) || !label.MatchString(p.Name) || !label.MatchString(p.Type) ||
			len(p.Version) > 128 || !version.MatchString(p.Version) ||
			a.FoundBy != '"' || a.Locations != '[' || a.Licenses != '[' || a.Language != '"' || a.CPEs != '[' || a.PURL != '"' {
			return ErrInvalid
		}
		if _, ok := byID[p.ID]; ok {
			return ErrInvalid
		}
		byID[p.ID] = p
		r.Packages = append(r.Packages, p)
	}
	seen := make(map[[3]string]bool)
	matched := make(map[string]bool)
	for group, rows := range [][]match{g.Matches, g.Ignored} {
		ignored := group == 1
		for _, m := range rows {
			p := m.Artifact.Package
			if want, ok := byID[p.ID]; !ok || want != p {
				return ErrMismatch
			}
			v := m.Vulnerability
			if !label.MatchString(v.ID) || v.Namespace != "" && !namespace.MatchString(v.Namespace) || m.Details == nil || ignored != (len(m.IgnoreRules) > 0) {
				return ErrInvalid
			}
			for _, items := range [][]present{m.Details, m.IgnoreRules} {
				for _, kind := range items {
					if kind != '{' {
						return ErrInvalid
					}
				}
			}
			key := [3]string{p.ID, v.Namespace, v.ID}
			if seen[key] {
				return ErrInvalid
			}
			seen[key] = true
			matched[p.ID] = true
			severity, ok := severities[v.Severity]
			if !ok {
				return ErrUnsupported
			}
			if v.Fix.State == nil {
				return ErrInvalid
			}
			fix := *v.Fix.State
			// The pinned TestJsonImgsPresenter includes an empty state.
			if fix == "" {
				fix = "unknown"
			}
			if _, ok := r.FixCounts[fix]; !ok || v.Fix.Versions == nil || (fix == "fixed") != (len(v.Fix.Versions) > 0) {
				return ErrInvalid
			}
			for _, v := range v.Fix.Versions {
				if v == "" {
					return ErrInvalid
				}
			}
			if !ignored {
				r.SeverityCounts[severity]++
				r.FixCounts[fix]++
			}
			r.Findings = append(r.Findings, Finding{PackageID: p.ID, Advisory: v.ID, Namespace: v.Namespace, Severity: severity, Fix: fix, Ignored: ignored})
		}
	}
	r.UnmatchedCount = len(artifacts) - len(matched)
	return nil
}

var severities = map[string]string{"Critical": "critical", "High": "high", "Medium": "medium", "Low": "low", "Negligible": "negligible", "Unknown": "unknown", "": "unknown"}

var timestamp = regexp.MustCompile(`^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,9})?(Z|[+-]([01][0-9]|2[0-3]):[0-5][0-9])$`)

func (r *Report) dates(d scanDescriptor, now time.Time) error {
	if d.DB.Status != nil && (!d.DB.Status.Valid || d.DB.Status.Error != "") {
		return ErrInvalid
	}
	limit := now
	if d.Timestamp != "" {
		stamp, err := time.Parse(time.RFC3339Nano, d.Timestamp)
		if err != nil || !timestamp.MatchString(d.Timestamp) || stamp.Year() < 1 || stamp.After(now) {
			return ErrInvalid
		}
		limit = stamp.UTC()
		r.ScanTimestamp = &limit
	}
	if d.DB.Status == nil || d.DB.Status.Built == "" {
		return nil
	}
	built, err := time.Parse(time.RFC3339, d.DB.Status.Built)
	if err != nil || !timestamp.MatchString(d.DB.Status.Built) || built.Year() < 1 || built.After(limit) {
		return ErrInvalid
	}
	utc := built.UTC()
	r.DatabaseBuilt = &utc
	r.Freshness = Fresh
	if now.Sub(built) > 5*24*time.Hour {
		r.Freshness = Stale
	}
	return nil
}
