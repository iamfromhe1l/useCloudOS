package platform

import (
	"encoding/json"
	"os"
	"reflect"
	"testing"

	"usecloudos/backend/internal/apppackage/upstreamlock"
)

func syncReviewExample(t *testing.T) json.RawMessage {
	t.Helper()
	b, err := os.ReadFile("testdata/syncthing-review-v2.schema.json")
	var schema struct {
		Const json.RawMessage `json:"const"`
	}
	if err != nil || json.Unmarshal(b, &schema) != nil || len(schema.Const) == 0 {
		t.Fatal("missing closed profile")
	}
	return schema.Const
}

// Runs without PostgreSQL as well. No extra fields, including builder IDs.
func TestSyncthingReviewProjection(t *testing.T) {
	m, err := upstreamlock.SyncthingSnapshot()
	if err != upstreamlock.ErrDigestOnly {
		t.Fatal(err)
	}
	view, err := displaySyncthingReview(m)
	if err != upstreamlock.ErrDigestOnly {
		t.Fatal(err)
	}
	b, err := json.Marshal(view)
	var got, want map[string]any
	if err != nil || json.Unmarshal(b, &got) != nil || json.Unmarshal(syncReviewExample(t), &want) != nil || !reflect.DeepEqual(got, want) {
		t.Fatal("unexpected wire fields")
	}
	m.ManifestDigest = m.IndexDigest
	if result, e := displaySyncthingReview(m); e == nil || e == upstreamlock.ErrDigestOnly || result != (syncthingReviewView{}) {
		t.Fatal("foreign manifest")
	}
}
