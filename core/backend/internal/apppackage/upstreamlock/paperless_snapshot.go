package upstreamlock

import (
	"embed"
	"errors"
	"io/fs"
)

//go:embed testdata/paperless-3.6.3/*.json testdata/paperless-3.6.3/*.json.bytes
var paperlessFiles embed.FS

const (
	paperlessDir  = "testdata/paperless-3.6.3/"
	paperlessLock = "sha256:ca94a2746a86caeb4fa3571bef007bb27612fd36f890d219094c260e3eabd1c6"
)

// ErrPaperlessProfile is a stricter HOLD than ErrDigestOnly. The PostgreSQL
// registry bytes match, but its index is outside the supported OCI profile.
var ErrPaperlessProfile = errors.New("Paperless metadata only: unsupported PostgreSQL index")

// PaperlessImage reports byte observations only. A linked manifest is not
// a verified statement. An empty link says nothing about external signatures.
type PaperlessImage struct {
	Service, Repository, Tag                  string
	IndexDigest, ManifestDigest, LinkedDigest string
}

type PaperlessMetadata struct {
	Release, Source, Revision, PublishedAt, Platform string
	Webserver, Broker, DB                            PaperlessImage
}

// PaperlessSnapshot never returns success. Only ErrPaperlessProfile carries
// observations. Corrupt or missing evidence suppresses the entire record.
func PaperlessSnapshot() (PaperlessMetadata, error) { return reviewPaperless(paperlessFiles) }

func reviewPaperless(files fs.FS) (PaperlessMetadata, error) {
	var none PaperlessMetadata
	m := PaperlessMetadata{
		Release: "v3.6.3", Source: "https://github.com/paperless-ngx/paperless-ngx", Revision: "53e5bf00b0c128b4b97abf112851c0448d22293c",
		PublishedAt: "2026-12-21T19:31:36Z", Platform: "linux/amd64",
		Webserver: PaperlessImage{
			Service: "webserver", Repository: "ghcr.io/paperless-ngx/paperless-ngx", Tag: "3.6.3",
			IndexDigest:    "sha256:51992fd0d2b070a52c55b389025ee13d80991f05828f3c07b360e15d6a58b517",
			ManifestDigest: "sha256:b89a80ab0557f69a9cb8c99d2cc410654761cc7c39015fad16f1a2546fe0e801",
			LinkedDigest:   "sha256:cf53f3f3d5ee8e730c2f1f140dd3884233a0113543763052ab0d764e122fa389",
		},
		Broker: PaperlessImage{
			Service: "broker", Repository: "docker.io/valkey/valkey", Tag: "9.2.2-alpine",
			IndexDigest:    "sha256:63acba13b60aa26caba528dd1db935fc635607daf043cd49f76162187059784c",
			ManifestDigest: "sha256:15a8c5f03d7c1398ea55cc3863900137d7ce9e96ddd97cf519fd8256fdb73135",
		},
		DB: PaperlessImage{
			Service: "db", Repository: "docker.io/library/postgres", Tag: "18.7",
			IndexDigest:    "sha256:6ffe8a1f493d046f17c6ba72238347d9b9c63bf90d1dd385ecee394942eaf8bc",
			ManifestDigest: "sha256:07315615d76e42127d2030b527f049d8a0af49e64f2b6fe6fcde26f9ce4bf786",
			LinkedDigest:   "sha256:5b7bea664d6bf23fa76a54b63ba6ecb34dd8de1ae9da964346f2c9883dae29b2",
		},
	}
	read := func(name string) []byte {
		b, err := fs.ReadFile(files, paperlessDir+name)
		if err != nil || len(b) > maxDocument {
			return nil
		}
		return b
	}
	raw, record := read("source.json"), read("release.json")
	var lock Release
	var release struct {
		ID         int    `json:"id"`
		URL        string `json:"html_url"`
		Tag        string `json:"tag_name"`
		Published  string `json:"published_at"`
		Draft      bool   `json:"draft"`
		Prerelease bool   `json:"prerelease"`
		Immutable  bool   `json:"immutable"`
	}
	if sum(raw) != paperlessLock || !decode(raw, &lock) || len(lock.Images) != 3 || len(lock.Assets) != 2 ||
		lock.Assets["release.json"] != sum(record) || lock.Assets["docker-compose.postgres.yml"] != "sha256:85206b8ae6cd74db70998de6479b4c1f7b50c077772a1af2c026c9ecb35b689c" ||
		!decode(record, &release) || release.ID != 491730050 || release.Draft || release.Prerelease || release.Immutable ||
		release.Tag != m.Release || release.Published != m.PublishedAt || release.URL != m.Source+"/releases/tag/"+m.Release {
		return none, badLock
	}

	for _, p := range []PaperlessImage{m.Webserver, m.Broker, m.DB} {
		index, leaf := read(p.Service+"-index.json.bytes"), read(p.Service+"-amd64.json.bytes")
		var linked []byte
		if p.LinkedDigest != "" {
			linked = read(p.Service + "-linked.json.bytes")
		}
		if err := m.checkImage(p, lock, raw, index, leaf, linked); err != nil {
			return none, err
		}
	}
	return m, ErrPaperlessProfile
}

// Validate all independent pins before interpreting any generic rejection.
// In particular, badIndex by itself can never establish a database match.
func (m PaperlessMetadata) checkImage(p PaperlessImage, lock Release, raw, index, leaf, linked []byte) error {
	w := Expected{Release: m.Release, Source: m.Source, Revision: m.Revision, Platform: m.Platform,
		LockDigest: paperlessLock, Service: p.Service, Tag: p.Tag, Pin: p.Repository + "@" + p.ManifestDigest}
	if !lock.matches(w) || lock.Images[p.Service] != (Image{Repository: p.Repository, Tag: p.Tag, Index: p.IndexDigest}) {
		return badLock
	}
	var idx imageIndex
	if sum(index) != p.IndexDigest || !decode(index, &idx) || idx.MediaType != ociIndex || idx.Schema != 2 {
		return badIndex
	}
	if sum(leaf) != p.ManifestDigest {
		return badLeaf
	}
	result := Review(w, raw, index, leaf)
	if p.Service == "db" {
		// Observe the one amd64 descriptor in this exact, hash-pinned index.
		// Never filter other platforms or strip vendor annotations to pass Review.
		if result != badIndex || !postgresObservation(idx, leaf, p.ManifestDigest) {
			return badIndex
		}
	} else if result != ErrDependencyOnly {
		return badLeaf
	}
	for _, e := range idx.Manifests {
		if e.Annotations[attTarget] != p.ManifestDigest {
			continue
		}
		if e.Annotations[attType] != "attestation-manifest" || e.MediaType != imageType || e.Digest != p.LinkedDigest || len(linked) != e.Size || sum(linked) != p.LinkedDigest {
			return badIndex
		}
		return nil
	}
	if p.LinkedDigest != "" || len(linked) != 0 {
		return badIndex
	}
	return nil
}

func postgresObservation(idx imageIndex, leaf []byte, pin string) bool {
	var manifest imageManifest
	if !decode(leaf, &manifest) || manifest.Schema != 2 || manifest.MediaType != imageType {
		return false
	}
	n := 0
	for _, e := range idx.Manifests {
		if e.Platform.OS != "linux" || e.Platform.Architecture != "amd64" {
			continue
		}
		n++
		if e.Platform.Variant != nil || e.descriptor != (descriptor{imageType, pin, len(leaf)}) {
			return false
		}
		for _, a := range []annotations{e.Annotations, manifest.Annotations} {
			if a[prefix+"version"] != "18.7" || a[prefix+"revision"] != "5f4fd2610c1a678ef1bc7ec2962e39f32d895387" ||
				a[prefix+"source"] != "https://github.com/docker-library/postgres.git#5f4fd2610c1a678ef1bc7ec2962e39f32d895387:18/trixie" {
				return false
			}
		}
	}
	return n == 1
}
