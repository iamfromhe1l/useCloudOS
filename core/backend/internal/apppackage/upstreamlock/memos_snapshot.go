package upstreamlock

import (
	"embed"
	"io/fs"
)

//go:embed testdata/memos-26.11.3/release.json testdata/memos-26.11.3/index.json.bytes testdata/memos-26.11.3/amd64.json.bytes testdata/memos-26.11.3/linked.json.bytes
var memosFiles embed.FS

const memosDir = "testdata/memos-26.11.3/"

// MemosMetadata records separate GitHub and GHCR observations. LinkedDigest
// identifies an attestation manifest, not its statement or a signature.
type MemosMetadata struct {
	Release, Source, Revision, PublishedAt, Platform, License  string
	Repository, Tag, IndexDigest, ManifestDigest, LinkedDigest string
}

// MemosSnapshot returns ErrDigestOnly with a complete offline observation.
// Missing or inconsistent evidence suppresses all fields. No result admits an image.
func MemosSnapshot() (MemosMetadata, error) { return reviewMemos(memosFiles) }

func reviewMemos(files fs.FS) (MemosMetadata, error) {
	var none MemosMetadata
	m := MemosMetadata{
		Release: "26.11.3", Source: "https://github.com/usememos/memos",
		Revision: "09a874553a767d0b627c430b896809cf4cf8c3e6", PublishedAt: "2026-11-28T05:54:50Z",
		Platform: "linux/amd64", License: "MIT", Repository: "ghcr.io/usememos/memos", Tag: "26.11.3",
		IndexDigest:    "sha256:544d36b5f2a0747addb16e320bd601fddf626e29d71ddcbd371c3443c2636274",
		ManifestDigest: "sha256:5466b9cc0b652b7f93bba3a3e5f4d77fd8552420c6e98ea07508a04d4bcef86a",
		LinkedDigest:   "sha256:acf3927b2fd8f03cb366f3ad76ae4dffd935da899870b3a3fad2942157788d48",
	}
	read := func(name, pin string, out any) int {
		b, err := fs.ReadFile(files, memosDir+name)
		if err != nil || len(b) > maxDocument || sum(b) != pin || !decode(b, out) {
			return 0
		}
		return len(b)
	}
	var r struct {
		ID         int    `json:"id"`
		Release    string `json:"tag_name"`
		URL        string `json:"html_url"`
		Draft      bool   `json:"draft"`
		Prerelease bool   `json:"prerelease"`
		Published  string `json:"published_at"`
		Ref        string `json:"ref"`
		Revision   string `json:"revision"`
		License    string `json:"license"`
		Repository string `json:"repository"`
		Tag        string `json:"tag"`
	}
	if read("release.json", "sha256:fe4387981d016df8a1f50ff1de84398f484ac8f12e319fc5299577b74f23000d", &r) == 0 ||
		r.ID != 461337761 || r.Draft || r.Prerelease || r.Release != m.Release || r.URL != m.Source+"/releases/tag/"+m.Release ||
		r.Published != m.PublishedAt || r.Ref != "refs/tags/"+m.Release || r.Revision != m.Revision || r.License != m.License || r.Repository != m.Repository || r.Tag != m.Tag {
		return none, badLock
	}

	var idx imageIndex
	var leaf imageManifest
	var linked memosLink
	if read("index.json.bytes", m.IndexDigest, &idx) == 0 {
		return none, badIndex
	}
	size := read("amd64.json.bytes", m.ManifestDigest, &leaf)
	w := Expected{Source: m.Source, Release: m.Release, Revision: m.Revision, Platform: m.Platform, Tag: m.Tag}
	if size == 0 || !leaf.valid(w, m.Repository, imageType) {
		return none, badLeaf
	}
	linkSize := read("linked.json.bytes", m.LinkedDigest, &linked)
	subject := descriptor{imageType, m.ManifestDigest, size}
	if linkSize == 0 || !linked.matches(subject) || !m.observedPair(idx, subject, linkSize) {
		return none, badIndex
	}
	return m, ErrDigestOnly
}

// The pinned index lacks the source annotations required by selectImage.
// Inspect only the selected descriptor pair in these exact bytes. Never
// synthesize annotations or turn a generic verification error into a match.
func (m MemosMetadata) observedPair(idx imageIndex, subject descriptor, linkSize int) bool {
	if idx.Schema != 2 || idx.MediaType != ociIndex || idx.Annotations != nil {
		return false
	}
	images, links := 0, 0
	for _, e := range idx.Manifests {
		p := e.Platform
		switch {
		case p.OS+"/"+p.Architecture == m.Platform:
			if p.Variant != nil || e.descriptor != subject || e.Annotations != nil {
				return false
			}
			images++
		case e.Annotations[attTarget] == subject.Digest:
			if p.OS != "unknown" || p.Architecture != "unknown" || p.Variant != nil || len(e.Annotations) != 2 || e.Annotations[attType] != "attestation-manifest" || e.descriptor != (descriptor{imageType, m.LinkedDigest, linkSize}) {
				return false
			}
			links++
		case e.Digest == subject.Digest || e.Digest == m.LinkedDigest:
			return false
		}
	}
	return images == 1 && links == 1
}

type memosLink struct {
	Schema    int    `json:"schemaVersion"`
	MediaType string `json:"mediaType"`
	Artifact  string `json:"artifactType"`
	Config    struct {
		descriptor
		Data string `json:"data"`
	} `json:"config"`
	Subject descriptor `json:"subject"`
	Layers  []struct {
		descriptor
		Annotations annotations `json:"annotations"`
	} `json:"layers"`
}

func (a memosLink) matches(subject descriptor) bool {
	if a.Schema != 2 || a.MediaType != imageType || a.Artifact != "application/vnd.docker.attestation.manifest.v1+json" ||
		a.Config.Data != "e30=" || a.Config.descriptor != (descriptor{"application/vnd.oci.empty.v1+json", sum([]byte("{}")), 2}) ||
		a.Subject != subject || len(a.Layers) != 1 {
		return false
	}
	layer := a.Layers[0]
	return layer.descriptor == (descriptor{"application/vnd.in-toto+json", "sha256:ca429f77087eac3783266953871b7f1f703941a6c82d898605ad5a0a984ef525", 26460}) &&
		len(layer.Annotations) == 1 && layer.Annotations["in-toto.io/predicate-type"] == "https://slsa.dev/provenance/v1"
}
