package upstreamlock

import (
	"embed"
	"io/fs"
)

// The four reviewed public documents are the only embedded inputs.
//
//go:embed testdata/jellyfin-12.4/source.json testdata/jellyfin-12.4/release.json testdata/jellyfin-12.4/index.json.bytes testdata/jellyfin-12.4/amd64.json.bytes
var jellyfinFiles embed.FS

// JellyfinMetadata is display evidence only. No package or activation identity.
type JellyfinMetadata struct {
	Release        string `json:"release"`
	PublishedAt    string `json:"publishedAt"`
	Source         string `json:"source"`
	Revision       string `json:"revision"`
	Repository     string `json:"repository"`
	Tag            string `json:"tag"`
	Platform       string `json:"platform"`
	IndexDigest    string `json:"indexDigest"`
	ManifestDigest string `json:"manifestDigest"`
	LockDigest     string `json:"lockDigest"`
	RecordDigest   string `json:"recordDigest"`
}

func JellyfinSnapshot() (JellyfinMetadata, bool) { return verifyJellyfin(jellyfinFiles) }

func verifyJellyfin(files fs.FS) (JellyfinMetadata, bool) {
	m := JellyfinMetadata{
		Release: "v12.4", PublishedAt: "2026-10-26T21:30:17Z",
		Source: "https://github.com/jellyfin/jellyfin", Revision: "83d0d0e7f76e23e2e085c8ff67d28b772d35967d",
		Repository: "ghcr.io/jellyfin/jellyfin", Tag: "12.4", Platform: "linux/amd64",
		IndexDigest:    "sha256:fea863d0cd9ec445985d9c75fc6ed64e38a1d2766cf0c250a33d553f4fc1b771",
		ManifestDigest: "sha256:7da5184caa38c553f219f6772476540081f392a68049e2b68c923f6daf877f8e",
		LockDigest:     "sha256:7552adf3ff176f77ed4aea35c4bbab0a7531aa59e548d6b90718e501981ad159",
		RecordDigest:   "sha256:4b21c6f081cbaf3c3c7861f036561e57a61c97684ec2785250afdcfbc3fffad4",
	}
	read := func(name, digest string) []byte {
		b, err := fs.ReadFile(files, "testdata/jellyfin-12.4/"+name)
		if err != nil || len(b) > maxDocument || sum(b) != digest {
			return nil
		}
		return b
	}
	lock := read("source.json", m.LockDigest)
	record := read("release.json", m.RecordDigest)
	index := read("index.json.bytes", m.IndexDigest)
	leaf := read("amd64.json.bytes", m.ManifestDigest)
	var r Release
	var release struct {
		Draft      bool   `json:"draft"`
		URL        string `json:"html_url"`
		ID         int    `json:"id"`
		Prerelease bool   `json:"prerelease"`
		Published  string `json:"published_at"`
		Tag        string `json:"tag_name"`
	}
	expected := Expected{LockDigest: m.LockDigest, Release: m.Release, Source: m.Source, Revision: m.Revision, Platform: m.Platform, Service: "jellyfin", Tag: m.Tag, Pin: m.Repository + "@" + m.ManifestDigest}
	if !decode(record, &release) || release.Draft || release.Prerelease || release.ID != 424790100 || release.Published != m.PublishedAt || release.Tag != m.Release || release.URL != m.Source+"/releases/tag/"+m.Release ||
		!decode(lock, &r) || len(r.Assets) != 1 || len(r.Images) != 1 || r.Assets["release.json"] != m.RecordDigest ||
		Review(expected, lock, index, leaf) != ErrDigestOnly {
		return JellyfinMetadata{}, false
	}
	return m, true
}
