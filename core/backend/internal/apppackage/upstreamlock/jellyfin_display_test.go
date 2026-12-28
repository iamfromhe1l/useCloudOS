package upstreamlock

import "testing"

func TestJellyfinProjectSnapshot(t *testing.T) {
	a, ok := JellyfinProjectSnapshot()
	if !ok || len(a.Blockers) != 16 || a.Status != "HOLD" {
		t.Fatal("missing source review")
	}
	a.Blockers[0] = "changed"
	b, ok := JellyfinProjectSnapshot()
	if !ok || b.Blockers[0] != "WebBase" {
		t.Fatal("shared evidence")
	}
	partial := JellyfinBuildSources()
	partial.WebBase.Platform = buildPlatform
	drift := JellyfinBuildSources()
	drift.Server = drift.Web
	for _, in := range []JellyfinBuildInputs{{}, partial, drift, syntheticInputs()} {
		if result, valid := projectDisplay(in); valid || result.Candidate != "" || len(result.Blockers) != 0 {
			t.Fatal("unreviewed display")
		}
	}
}
