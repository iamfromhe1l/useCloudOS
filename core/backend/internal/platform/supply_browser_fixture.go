//go:build linux && storebrowser

package platform

import (
	"context"
	"strings"
	"time"
)

// WithSupplyBrowserFixture injects one fictional, immutable aggregate into
// the protected router. Scenarios are harness inputs, never HTTP options.
// No report ingestion, file access, authentication or admission overrides.
func (h HTTP) WithSupplyBrowserFixture(app, service, scenario string) HTTP {
	h.supplySource = nil
	id, ok := candidateImage(app, service)
	if !ok {
		return h
	}
	now := time.Now().UTC()
	r := supplyReport{
		ObservedAt: now.Add(-time.Minute), DatabaseBuiltAt: now.Add(-time.Hour),
		Incomplete: true, PackageCount: 31, MatchCount: 2,
		Severity: severityCounts{High: 1, Unknown: 1}, Fix: fixCounts{Fixed: 1, Unknown: 1},
	}
	// Synthetic, explicitly stipulated independent scan receipt.
	receipt := "sha256:" + strings.Repeat("b", 64)
	switch scenario {
	case "available":
	case "stale":
		r.DatabaseBuiltAt = now.Add(-121 * time.Hour)
	case "zero":
		r.MatchCount = 0
		r.Severity = severityCounts{}
		r.Fix = fixCounts{}
	case "unlinked":
		receipt = ""
	case "unknown":
		r.DatabaseBuiltAt = time.Time{}
	default:
		return h
	}
	h.supplySource = browserSupply{supplySnapshot{composition: id, scan: id,
		sbomDigest:     "sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
		scanSBOMDigest: receipt, report: r}}
	return h
}

type browserSupply struct{ snapshot supplySnapshot }

func (b browserSupply) lookup(ctx context.Context, id imageSubject) (supplySnapshot, func() bool) {
	if ctx.Err() != nil || id != b.snapshot.composition {
		return supplySnapshot{}, nil
	}
	return b.snapshot, func() bool { return true }
}
