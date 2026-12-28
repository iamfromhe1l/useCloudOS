package upstreamlock

import (
	"bytes"
	"os"
	"strings"
	"testing"
)

func TestJellyfinReleaseMetadata(t *testing.T) {
	read := func(name string) []byte {
		t.Helper()
		b, err := os.ReadFile("testdata/jellyfin-12.4/" + name)
		if err != nil {
			t.Fatal(err)
		}
		return b
	}
	// Separate server release tag, container tag and platform digest.
	// No useCloudOS package version is assigned by this review.
	w := Expected{
		LockDigest: "sha256:7552adf3ff176f77ed4aea35c4bbab0a7531aa59e548d6b90718e501981ad159",
		Release:    "v12.4", Source: "https://github.com/jellyfin/jellyfin",
		Revision: "83d0d0e7f76e23e2e085c8ff67d28b772d35967d",
		Platform: "linux/amd64", Service: "jellyfin", Tag: "12.4",
		Pin: "ghcr.io/jellyfin/jellyfin@sha256:7da5184caa38c553f219f6772476540081f392a68049e2b68c923f6daf877f8e",
	}
	s := sample{w, read("source.json"), read("index.json.bytes"), read("amd64.json.bytes")}
	asset := read("release.json")
	var record struct {
		Draft      bool   `json:"draft"`
		URL        string `json:"html_url"`
		ID         int    `json:"id"`
		Prerelease bool   `json:"prerelease"`
		Published  string `json:"published_at"`
		Tag        string `json:"tag_name"`
	}
	var lock Release
	if !decode(s.lock, &lock) || len(lock.Images) != 1 || len(lock.Assets) != 1 || lock.Assets["release.json"] != sum(asset) ||
		!decode(asset, &record) || record.Draft || record.Prerelease || record.ID != 424790100 || record.Published != "2026-10-26T21:30:17Z" ||
		record.URL != w.Source+"/releases/tag/"+w.Release || record.Tag != w.Release {
		t.Fatal("release record mismatch")
	}
	if len(s.index) != 743 || sum(s.index) != "sha256:fea863d0cd9ec445985d9c75fc6ed64e38a1d2766cf0c250a33d553f4fc1b771" || len(s.leaf) != 2283 {
		t.Fatal("registry bytes changed")
	}
	if err := s.review(); err != ErrDigestOnly {
		t.Fatalf("want digest match with provenance HOLD, got %v", err)
	}
	for name, change := range map[string]func(*sample){
		"other platform":              func(s *sample) { s.want.Platform = "linux/arm64" },
		"tag substitution":            func(s *sample) { s.want.Tag = "latest" },
		"other revision":              func(s *sample) { s.want.Revision = strings.Repeat("a", 40) },
		"index as leaf":               func(s *sample) { s.want.Pin = "ghcr.io/jellyfin/jellyfin@" + sum(s.index) },
		"foreign repository":          func(s *sample) { s.want.Pin = "registry.invalid/app@" + sum(s.leaf) },
		"changed lock":                func(s *sample) { s.lock = append(bytes.Clone(s.lock), ' ') },
		"changed list":                func(s *sample) { s.index = append(bytes.Clone(s.index), ' ') },
		"same size leaf substitution": func(s *sample) { s.leaf = bytes.Replace(s.leaf, []byte("15054"), []byte("15055"), 1) },
	} {
		t.Run(name, func(t *testing.T) {
			bad := s
			change(&bad)
			if err := bad.review(); err != badLeaf && err != badIndex && err != badLock {
				t.Fatalf("unexpected match: %v", err)
			}
		})
	}
}

// Reuse the synthetic OCI fixture's outer commitments. Replace the complete
// media family before hashing and omit all OCI-only claims from the list.
func dockerFixture(leaf, index func(string) string) sample {
	return fixture("pair", func(s string) string {
		s = strings.NewReplacer(imageType, dockerImage, "application/vnd.oci.image.config.v1+json", dockerConfig, "application/vnd.oci.image.layer.v1.tar+gzip", dockerLayer).Replace(s)
		if leaf != nil {
			return leaf(s)
		}
		return s
	}, func(s string) string {
		before, _, _ := strings.Cut(s, `"annotations":`)
		_, after, _ := strings.Cut(s, `"manifests":`)
		s = strings.NewReplacer(ociIndex, dockerList, imageType, dockerImage).Replace(before + `"manifests":` + after)
		if index != nil {
			return index(s)
		}
		return s
	}, nil)
}

func TestDockerSchema2(t *testing.T) {
	// Even identical release and image tags cannot establish source.
	if got := dockerFixture(nil, nil).review(); got != ErrDigestOnly {
		t.Fatal(got)
	}
	if got := dockerFixture(nil, replace(`"size":`, `"size":9`)).review(); got != badLeaf {
		t.Fatal("descriptor size mismatch", got)
	}
	duplicate := func(other func(string) string) func(string) string {
		return func(s string) string {
			prefix, rest, _ := strings.Cut(s, `"manifests":[`)
			entry := strings.TrimSuffix(rest, "]}")
			return prefix + `"manifests":[` + entry + "," + other(entry) + "]}"
		}
	}
	for name, mutate := range map[string]func(string) string{
		"OCI list":         replace(dockerList, ociIndex),
		"OCI entry":        replace(dockerImage, imageType),
		"schema one":       replace(`"schemaVersion":2`, `"schemaVersion":1`),
		"duplicate key":    replace(`"mediaType":`, `"mediaType":"ignored","mediaType":`),
		"duplicate digest": duplicate(strings.NewReplacer("arm64", "arm", "v8", "v7").Replace),
		"duplicate platform": duplicate(func(s string) string {
			start, tail, _ := strings.Cut(s, "sha256:")
			return start + sum([]byte("other")) + tail[64:]
		}),
		"variant missing":     replace(`,"variant":"v8"`, ""),
		"variant alias":       replace("arm64", "arm64/v8"),
		"negative size":       replace(`"size":`, `"size":-`),
		"wrong digest":        replace("sha256:", "sha512:"),
		"unselected platform": replace("linux", "windows"),
		"list annotations":    replace(`"manifests":`, `"annotations":{},"manifests":`),
		"entry annotations":   replace(`"platform":`, `"annotations":{},"platform":`),
		"oversize":            func(s string) string { return s + strings.Repeat(" ", maxDocument) },
	} {
		t.Run(name, func(t *testing.T) {
			if got := dockerFixture(nil, mutate).review(); got != badIndex {
				t.Fatalf("want index rejection, got %v", got)
			}
		})
	}
	for name, mutate := range map[string]func(string) string{
		"OCI leaf":         replace(dockerImage, imageType),
		"OCI config":       replace(dockerConfig, "application/vnd.oci.image.config.v1+json"),
		"OCI layer":        replace(dockerLayer, "application/vnd.oci.image.layer.v1.tar+gzip"),
		"foreign layer":    replace(dockerLayer, "application/vnd.docker.image.rootfs.foreign.diff.tar.gzip"),
		"forged source":    replace(`"layers":`, `"annotations":{"org.opencontainers.image.source":"https://github.com/example/pair"},"layers":`),
		"external URL":     replace(`"size":34`, `"urls":["https://example.invalid"],"size":34`),
		"duplicate config": replace(`"config":`, `"config":{},"config":`),
		"malformed":        func(s string) string { return s[:len(s)-1] },
		"empty layer":      replace(`"size":34`, `"size":0`),
		"null":             replace(`"size":34`, `"size":null`),
	} {
		t.Run(name, func(t *testing.T) {
			if got := dockerFixture(mutate, nil).review(); got != badLeaf {
				t.Fatalf("want manifest rejection, got %v", got)
			}
		})
	}
	if got := dockerFixture(func(s string) string { return s + strings.Repeat(" ", maxDocument) }, nil).review(); got != badIndex {
		t.Fatal("oversized leaf descriptor accepted", got)
	}
}
