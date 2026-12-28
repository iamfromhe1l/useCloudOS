package upstreamlock

import (
	"embed"
	"io/fs"
)

//go:embed testdata/syncthing-2.2.0/source.json testdata/syncthing-2.2.0/release.json testdata/syncthing-2.2.0/index.json.bytes testdata/syncthing-2.2.0/amd64.json.bytes testdata/syncthing-2.2.0/attestation-index-entry.json.bytes
var syncthingFiles embed.FS

const syncthingDir = "testdata/syncthing-2.2.0/"

// SyncthingMetadata identifies a release and its manifest descriptors only.
// PredicateDigest identifies a separate statement, not authenticated evidence.
type SyncthingMetadata struct {
	Release, PublishedAt, Source, Revision                                  string
	Repository, Tag, Platform                                               string
	IndexDigest, ManifestDigest, AttestationManifestDigest, PredicateDigest string
}

// SyncthingSnapshot returns metadata with ErrDigestOnly on an exact match.
// All other outcomes suppress the record. No outcome authorizes installation.
func SyncthingSnapshot() (SyncthingMetadata, error) { return reviewSyncthing(syncthingFiles) }

func reviewSyncthing(files fs.FS) (SyncthingMetadata, error) {
	const lockHash = "sha256:8cd26753354fcb32fa17f094840354bcad79904eddce55b048a82b7c8c688a25"
	const recordHash = "sha256:3023cecf200ac636d76ea605f0ef8e7f37824ac7d3f8ebf988dc51aa3f360a19"
	m := SyncthingMetadata{
		Release: "v2.2.0", PublishedAt: "2026-12-08T10:17:33Z", Source: "https://github.com/syncthing/syncthing", Revision: "4c7658921531133bfcb7f73679bf4263555d5332",
		Repository: "ghcr.io/syncthing/syncthing", Tag: "2.2.0", Platform: "linux/amd64",
		IndexDigest:               "sha256:49a99e4b6c1304ecd7b726a0fc04c6481a51aa47b5b1cecfb7b595f2ef4f9078",
		ManifestDigest:            "sha256:a250857548bf876094264846dc34fb3edfdb41421d84325596d16a138a21e4f5",
		AttestationManifestDigest: "sha256:11c88f9c11ea2dff08b8e58980611a6c3c836d164972effeaf7be1a176a7bddf",
		PredicateDigest:           "sha256:76badc1695c6073ed0571ea254a853bb0106990cfc164a87fee3c20727c4637e",
	}
	read := func(name string) []byte {
		raw, err := fs.ReadFile(files, syncthingDir+name)
		if err != nil || len(raw) > maxDocument {
			return nil
		}
		return raw
	}
	lock, record := read("source.json"), read("release.json")
	index, leaf := read("index.json.bytes"), read("amd64.json.bytes")
	var r Release
	var release struct {
		ID         int    `json:"id"`
		URL        string `json:"html_url"`
		Tag        string `json:"tag_name"`
		Draft      bool   `json:"draft"`
		Prerelease bool   `json:"prerelease"`
		Immutable  bool   `json:"immutable"`
		Published  string `json:"published_at"`
		Image      string `json:"image"`
		Checksum   struct {
			Name   string `json:"name"`
			Digest string `json:"digest"`
		} `json:"checksum"`
	}
	if sum(record) != recordHash || !decode(record, &release) || release.ID != 473551074 || release.Draft || release.Prerelease || !release.Immutable ||
		release.Tag != m.Release || release.URL != m.Source+"/releases/tag/"+m.Release || release.Published != m.PublishedAt ||
		release.Image != m.Repository+":"+m.Tag || release.Checksum.Name != "sha256sum.txt.asc" || !digest.MatchString(release.Checksum.Digest) ||
		!decode(lock, &r) || len(r.Images) != 1 || len(r.Assets) != 1 || r.Assets["release.json"] != recordHash || r.Images["syncthing"].Index != m.IndexDigest {
		return SyncthingMetadata{}, badLock
	}
	w := Expected{LockDigest: lockHash, Release: m.Release, Source: m.Source, Revision: m.Revision, Platform: m.Platform, Service: "syncthing", Tag: m.Tag, Pin: m.Repository + "@" + m.ManifestDigest}
	// The real GitHub and OCI tags differ. Review checks the full chain
	// but classifies separately tagged OCI inputs as dependency-only.
	if err := Review(w, lock, index, leaf); err != ErrDependencyOnly {
		return SyncthingMetadata{}, badLeaf
	}
	var idx imageIndex
	if !decode(index, &idx) || !m.linkedPredicate(idx, leaf, read("attestation-index-entry.json.bytes")) {
		return SyncthingMetadata{}, badIndex
	}
	return m, ErrDigestOnly
}

// Review already enforces unique descriptor digests and attestation targets.
// Additionally bind the advertised statement descriptor to the selected subject.
func (m SyncthingMetadata) linkedPredicate(idx imageIndex, leaf, raw []byte) bool {
	var att struct {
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
	if !decode(raw, &att) || att.Schema != 2 || att.MediaType != imageType || att.Artifact != "application/vnd.docker.attestation.manifest.v1+json" ||
		att.Config.Data != "e30=" || att.Config.descriptor != (descriptor{"application/vnd.oci.empty.v1+json", sum([]byte("{}")), 2}) ||
		att.Subject != (descriptor{imageType, m.ManifestDigest, len(leaf)}) || len(att.Layers) != 1 {
		return false
	}
	layer := att.Layers[0]
	if layer.descriptor != (descriptor{"application/vnd.in-toto+json", m.PredicateDigest, 22237}) || len(layer.Annotations) != 1 || layer.Annotations["in-toto.io/predicate-type"] != "https://slsa.dev/provenance/v1" {
		return false
	}
	for _, e := range idx.Manifests {
		if e.Annotations[attTarget] == m.ManifestDigest {
			return e.Digest == m.AttestationManifestDigest && sum(raw) == e.Digest && len(raw) == e.Size
		}
	}
	return false
}
