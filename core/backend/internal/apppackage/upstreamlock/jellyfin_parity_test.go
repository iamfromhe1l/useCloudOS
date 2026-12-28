//go:build jellyfinparity

package upstreamlock

import (
	"bytes"
	"encoding/json"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"testing"
)

// Run only in the offline contract job. The Node process receives constructor
// bytes on stdin, never an expected digest or a validation callback.
func TestJellyfinPlannerParity(t *testing.T) {
	dir := filepath.Join("..", "..", "..", "..", "..", "scripts", "build")
	read := func(name string) []byte {
		t.Helper()
		raw, err := os.ReadFile(filepath.Join(dir, name))
		if err != nil {
			t.Fatal(err)
		}
		return raw
	}
	const sourceHash = "sha256:a19c2347eb62f42a12bcec13df965d3264b8ba3d33ce985fbcf47e0e6245ab9a"
	const fixtureHash = "sha256:663ee52452daabba18f4e877651154eae5a89d8bc08c1cb73b075d66b1c8acf1"
	source := buildJSON(t, JellyfinBuildSources())
	fixture := buildJSON(t, syntheticInputs())
	for _, v := range []struct {
		name, digest string
		raw          []byte
		want         error
	}{
		{"jellyfin-inputs.json.bytes", sourceHash, source, ErrBuildInputs},
		{"jellyfin-synthetic.json.bytes", fixtureHash, fixture, nil},
	} {
		if !bytes.Equal(read(v.name), v.raw) || sum(v.raw) != v.digest || CheckJellyfinBuildInputs(v.digest, v.raw) != v.want {
			t.Fatalf("unreviewed declaration drift: %s", v.name)
		}
	}
	const bridge = `
 import { readFileSync } from 'node:fs'
 import { plan, syntheticPlan } from './jellyfin-plan.mjs'
 const raw = readFileSync(0)
 process.stdout.write(JSON.stringify([plan(raw), syntheticPlan(raw)]))
 `
	type result struct {
		Status, ProvenanceStatus, InputDigest string
		Steps                                 [][]string
		Blockers                              []string
		Inputs                                json.RawMessage
	}
	held := func(r result) bool { return r.Status == "HOLD" && r.Steps != nil && len(r.Steps) == 0 }
	for _, tc := range []struct {
		name   string
		raw    []byte
		digest string
	}{
		{"sources", source, sourceHash},
		{"fixture", fixture, fixtureHash},
		{"newline", append(bytes.Clone(fixture), '\n'), fixtureHash},
		{"malformed", fixture[:len(fixture)-1], fixtureHash},
		{"changed", bytes.Replace(fixture, []byte("0.0.1-test"), []byte("0.0.9-test"), 1), fixtureHash},
	} {
		t.Run(tc.name, func(t *testing.T) {
			cmd := exec.CommandContext(t.Context(), "node", "--input-type=module", "-e", bridge)
			cmd.Dir = dir
			cmd.Stdin = bytes.NewReader(tc.raw)
			out, err := cmd.Output()
			var pair []result
			if err != nil || json.Unmarshal(out, &pair) != nil || len(pair) != 2 || !held(pair[0]) {
				t.Fatal("plan must hold", err)
			}
			rendered := pair[1]
			switch tc.name {
			case "sources":
				preview, ok := JellyfinProjectSnapshot()
				if !ok || !slices.Equal(preview.Blockers, pair[0].Blockers) || len(pair[0].Blockers) != 16 || !held(rendered) {
					t.Fatal("incomplete source lock")
				}
			case "fixture":
				if rendered.Status != "SYNTHETIC_PLAN_ONLY" || rendered.ProvenanceStatus != "HOLD" || rendered.InputDigest != fixtureHash || !bytes.Equal(rendered.Inputs, fixture) || len(rendered.Steps) == 0 {
					t.Fatal("fixture is only a declaration")
				}
			default:
				if CheckJellyfinBuildInputs(tc.digest, tc.raw) != ErrBuildInputs || !held(rendered) {
					t.Fatal("changed bytes accepted")
				}
			}
		})
	}
	// Even a complete synthetic declaration in the CLI input slot cannot
	// unlock steps. Exercise the actual executable module in isolation.
	tmp := t.TempDir()
	for name, data := range map[string][]byte{"jellyfin-plan.mjs": read("jellyfin-plan.mjs"), "jellyfin-inputs.json.bytes": fixture} {
		if err := os.WriteFile(filepath.Join(tmp, name), data, 0600); err != nil {
			t.Fatal(err)
		}
	}
	cmd := exec.CommandContext(t.Context(), "node", "jellyfin-plan.mjs")
	cmd.Dir = tmp
	out, err := cmd.Output()
	var exit *exec.ExitError
	var cli result
	if !errors.As(err, &exit) || exit.ExitCode() != 1 || json.Unmarshal(out, &cli) != nil || !held(cli) {
		t.Fatal("fixture must not unlock CLI")
	}
}
