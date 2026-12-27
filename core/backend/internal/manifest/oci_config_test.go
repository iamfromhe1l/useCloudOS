package manifest_test

import (
	"encoding/json"
	"os"
	"slices"
	"strings"
	"testing"

	"usecloudos/backend/internal/manifest"
)

func TestOCIConfigContract(t *testing.T) {
	raw, err := os.ReadFile("../../../../packages/manifest/testdata/oci-config.json")
	if err != nil {
		t.Fatal(err)
	}
	var fixtures struct {
		Base  map[string]any
		Cases []struct {
			Valid, NoGrant bool
			Network        []string
			Image          string
			Config         any
		}
	}
	if err = json.Unmarshal(raw, &fixtures); err != nil {
		t.Fatal(err)
	}
	for i, c := range fixtures.Cases {
		m := fixtures.Base
		r := m["runtime"].(map[string]any)
		image := r["image"]
		if c.Image != "" {
			r["image"] = c.Image
		}
		m["permissions"] = append([]string{"storage.app-data"}, c.Network...)
		if c.NoGrant {
			m["permissions"] = []string{}
		}
		r["config"] = c.Config
		encoded, _ := json.Marshal(m)
		parsed, err := manifest.Parse(encoded)
		if (err == nil) != c.Valid {
			t.Fatalf("case %d: %v", i, err)
		}
		if err != nil && strings.Contains(err.Error(), "fixture-sensitive") {
			t.Fatal("value disclosed")
		}
		if i == 0 && !slices.Equal(parsed.Runtime.Config.Environment(), []string{"LANG=C.UTF-8", "LOG_LEVEL=warn", "TZ=UTC"}) {
			t.Fatal("unstable env order")
		}
		r["image"] = image
	}
}

func TestInvalidOCIYAML(t *testing.T) {
	source := `apiVersion: usecloud.io/v1
kind: App
metadata: {id: fixture, name: Example, description: Fixture, author: Example, version: 1.0.0}
platform: {minVersion: 0.1.0, hostVersion: 1}
permissions: [storage.app-data]
navigation: {desktop: false, dock: false, icon: apps, colorRole: primary}
runtime:
  type: container
  internalPort: 8080
  image: example@sha256:` + strings.Repeat("a", 64) + "\n  config: "
	if _, err := manifest.Parse([]byte(source + "{env: {TZ: UTC}}")); err != nil {
		t.Fatal(err)
	}
	for _, value := range []string{"{env: {TZ: &utc UTC, LANG: *utc}}", "{env: {TZ: UTC, TZ: fixture-sensitive}}", "{env: {TZ: [fixture-sensitive]}}", "{env: {fixture-sensitive: UTC}}", "{env: {TZ: UTC}, dataTarget: null}"} {
		_, err := manifest.Parse([]byte(source + value))
		if err == nil || strings.Contains(err.Error(), "fixture-sensitive") {
			t.Fatal("failed to safely reject malformed config")
		}
	}
}
