//go:build linux && storebrowser

package platform

import (
	"testing"
	"time"
)

func TestSupplyBrowserFixture(t *testing.T) {
	id, _ := candidateImage("paperless", "broker")
	other, _ := candidateImage("paperless", "db")
	for _, mode := range []string{"available", "zero", "stale", "unknown", "unlinked"} {
		h := HTTP{}.WithSupplyBrowserFixture(id.App, id.Service, mode)
		if h.supplySource == nil {
			t.Fatal(mode)
		}
		if _, valid := h.supplySource.lookup(t.Context(), other); valid != nil {
			t.Fatal("cross-service")
		}
		snapshot, valid := h.supplySource.lookup(t.Context(), id)
		if valid == nil || !valid() {
			t.Fatal(mode)
		}
		v := snapshot.view(id, time.Now())
		switch mode {
		case "unknown", "unlinked":
			if v.Status != "unknown" || v.Report != nil || (v.SBOMLink == "matched") != (mode == "unknown") {
				t.Fatal(mode)
			}
		case "zero":
			if v.Status != "available" || v.Report == nil || v.Report.MatchCount != 0 || !v.Report.Incomplete {
				t.Fatal(mode)
			}
		default:
			if v.Status != mode || v.Report == nil || v.Report.MatchCount != 2 || !v.Report.Incomplete {
				t.Fatal(mode)
			}
		}
	}
	if (HTTP{}).WithSupplyBrowserFixture("paperless", "broker", "unexpected").supplySource != nil {
		t.Fatal("unknown mode")
	}
}
