package apppackage

import (
	"bytes"
	"encoding/json"
	"os"
	"testing"

	g "usecloudos/backend/internal/manifest/groupcandidate"
)

// Compare the bundled, display-only projection against the reviewed release.
// The projection is never read for signature checks, grants or placement.
func checkReleaseProjection(t *testing.T, raw []byte, src immichSource, c g.GroupCandidate, order g.GroupPlan, data g.DataPlan) {
	t.Helper()
	var services []map[string]string
	for _, id := range order.Start {
		target, _ := data.Target(id)
		services = append(services, map[string]string{"name": id, "target": target})
	}
	projection := map[string]any{
		"name": c.Metadata.Name, "release": src.Release, "platform": src.Platform,
		"candidate": metadataDigest(raw), "compose": src.Assets["docker-compose.yml"],
		"services": services,
	}
	want, err := json.Marshal(projection)
	if err != nil {
		t.Fatal(err)
	}
	got, err := os.ReadFile("../../../../apps/containers/frontend/src/features/compose-preview/profiles/immich-v3.4.2.json")
	if err != nil {
		t.Fatal(err)
	}
	var profile struct{ Plan map[string]any }
	if err := json.Unmarshal(got, &profile); err != nil {
		t.Fatal(err)
	}
	actual, err := json.Marshal(profile.Plan)
	if err != nil || !bytes.Equal(actual, want) {
		t.Fatalf("stale Containers release projection (%v), expected:\n%s", err, want)
	}
}
