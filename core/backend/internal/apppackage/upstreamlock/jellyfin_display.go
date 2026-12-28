package upstreamlock

import (
	"encoding/json/v2"
	"reflect"
)

// This commits to the incomplete #235 declaration, never to a complete lock.
const jellyfinSourceDigest = "sha256:a19c2347eb62f42a12bcec13df965d3264b8ba3d33ce985fbcf47e0e6245ab9a"

// JellyfinProjectDisplay is deliberately separate from official image metadata.
// No inventory values, runner steps or fixture-derived identities are exposed.
type JellyfinProjectDisplay struct {
	Candidate    string   `json:"candidate"`
	Platform     string   `json:"platform"`
	Server       string   `json:"server"`
	Web          string   `json:"web"`
	Packaging    string   `json:"packaging"`
	Dockerfile   string   `json:"dockerfile"`
	Status       string   `json:"status"`
	Blockers     []string `json:"blockers"`
	Publisher    *string  `json:"publisher"`
	OutputDigest *string  `json:"outputDigest"`
	Package      *string  `json:"package"`
	Provenance   string   `json:"provenance"`
	Installation string   `json:"installation"`
}

func JellyfinProjectSnapshot() (JellyfinProjectDisplay, bool) {
	return projectDisplay(JellyfinBuildSources())
}

func projectDisplay(b JellyfinBuildInputs) (JellyfinProjectDisplay, bool) {
	raw, err := json.Marshal(b)
	if err != nil || sum(raw) != jellyfinSourceDigest || CheckJellyfinBuildInputs(jellyfinSourceDigest, raw) != ErrBuildInputs {
		return JellyfinProjectDisplay{}, false
	}
	// The pinned source-only constructor leaves each missing field entirely
	// zero. Preserve declaration order and compare with the CLI in parity tests.
	v := reflect.ValueOf(b)
	var missing []string
	for i := 0; i < v.NumField(); i++ {
		if v.Field(i).IsZero() {
			missing = append(missing, v.Type().Field(i).Name)
		}
	}
	if len(missing) != 15 {
		return JellyfinProjectDisplay{}, false
	}
	return JellyfinProjectDisplay{
		Candidate: b.Candidate, Platform: b.Platform, Server: b.Server, Web: b.Web, Packaging: b.Packaging, Dockerfile: b.Dockerfile,
		Status: "HOLD", Blockers: append(missing, "independentLock"), Provenance: "unproven", Installation: "blocked",
	}, true
}
