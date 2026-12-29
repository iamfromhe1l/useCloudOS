package platform

import (
	"time"

	"usecloudos/backend/internal/supplychain"
)

// scanObservation is independent of both documents and of the parser's
// expected hashes. An image source alone cannot establish consumedSBOM.
// Only synthetic observations exist today.
type scanObservation struct {
	subject                  imageSubject
	scanDigest, consumedSBOM string
	observedAt               time.Time
}

// projectSupply retains only value-type aggregates. Callers must discard the
// parsed inventory and findings. Matching commitments do not prove origin.
func projectSupply(id imageSubject, r supplychain.Report, observation scanObservation) supplySnapshot {
	if observation.subject != id || id.Platform != r.Platform || id.ManifestDigest != r.ManifestDigest ||
		r.Binding != "imported_unverified" || !r.Incomplete || r.SyftVersion != supplychain.SyftVersion ||
		r.GrypeVersion != supplychain.GrypeVersion || r.SchemaVersion != supplychain.SchemaVersion ||
		!evidenceDigest.MatchString(r.ScanDigest) || r.ScanDigest != observation.scanDigest ||
		!evidenceDigest.MatchString(r.SBOMDigest) || r.SBOMDigest != observation.consumedSBOM ||
		r.SBOMDigest == r.ScanDigest || r.ScanDigest == id.ManifestDigest || r.SBOMDigest == id.ManifestDigest ||
		observation.observedAt.IsZero() || r.IgnoredCount < 0 || r.IgnoredCount > supplychain.MaxFindings ||
		r.MatchCount < 0 || r.MatchCount > supplychain.MaxFindings-r.IgnoredCount ||
		len(r.Findings) != r.MatchCount+r.IgnoredCount || len(r.Packages) != r.PackageCount {
		return supplySnapshot{}
	}
	// Compare every known date, including scans with no database date.
	latestBuild := observation.observedAt
	if stamp := r.ScanTimestamp; stamp != nil {
		if stamp.IsZero() || stamp.After(observation.observedAt) {
			return supplySnapshot{}
		}
		latestBuild = *stamp
	}
	if r.DatabaseBuilt != nil && r.DatabaseBuilt.After(latestBuild) {
		return supplySnapshot{}
	}
	s, f := r.SeverityCounts, r.FixCounts
	report := supplyReport{
		ObservedAt: observation.observedAt, Incomplete: true,
		PackageCount: r.PackageCount, MatchCount: r.MatchCount,
		Severity: severityCounts{Critical: s["critical"], High: s["high"], Medium: s["medium"], Low: s["low"], Negligible: s["negligible"], Unknown: s["unknown"]},
		Fix:      fixCounts{Fixed: f["fixed"], NotFixed: f["not-fixed"], WontFix: f["wont-fix"], Unknown: f["unknown"]},
	}
	if r.DatabaseBuilt != nil && (r.Freshness == supplychain.Fresh || r.Freshness == supplychain.Stale) {
		report.DatabaseBuiltAt = *r.DatabaseBuilt
	}
	return supplySnapshot{composition: id, scan: observation.subject, sbomDigest: r.SBOMDigest, scanSBOMDigest: observation.consumedSBOM, report: report}
}
