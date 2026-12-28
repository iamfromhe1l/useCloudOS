package upstreamlock

import (
	"bytes"
	"io/fs"
	"strings"
	"testing"
	"testing/fstest"
)

func TestSyncthingSnapshot(t *testing.T) {
	m, err := SyncthingSnapshot()
	if err != ErrDigestOnly || m.Release != "v2.2.0" || m.Tag != "2.2.0" || m.Platform != "linux/amd64" || m.Repository != "ghcr.io/syncthing/syncthing" ||
		m.Revision != "4c7658921531133bfcb7f73679bf4263555d5332" || m.IndexDigest != "sha256:49a99e4b6c1304ecd7b726a0fc04c6481a51aa47b5b1cecfb7b595f2ef4f9078" ||
		m.ManifestDigest != "sha256:a250857548bf876094264846dc34fb3edfdb41421d84325596d16a138a21e4f5" {
		t.Fatal("expected exact metadata and HOLD", err)
	}
	files := fstest.MapFS{}
	items, err := fs.ReadDir(syncthingFiles, strings.TrimSuffix(syncthingDir, "/"))
	if err != nil || len(items) != 5 {
		t.Fatal("fixture set")
	}
	for _, item := range items {
		path := syncthingDir + item.Name()
		raw, err := syncthingFiles.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		files[path] = &fstest.MapFile{Data: raw}
	}
	deny := func(t *testing.T) {
		t.Helper()
		if got, err := reviewSyncthing(files); err == nil || err == ErrDigestOnly || got != (SyncthingMetadata{}) {
			t.Fatal("partial evidence exposed", err)
		}
	}
	for path, file := range files {
		t.Run(path, func(t *testing.T) {
			delete(files, path)
			deny(t)
			altered := bytes.Clone(file.Data)
			altered[0] = ' '
			files[path] = &fstest.MapFile{Data: altered}
			deny(t)
			files[path] = &fstest.MapFile{Data: append(bytes.Clone(file.Data), ' ')}
			deny(t)
			files[path] = file
		})
	}
	index := files[syncthingDir+"index.json.bytes"].Data
	leaf := files[syncthingDir+"amd64.json.bytes"].Data
	att := files[syncthingDir+"attestation-index-entry.json.bytes"].Data
	if len(index) != 2385 || len(leaf) != 1241 || len(att) != 838 {
		t.Fatal("registry response size")
	}
	// Rehash the candidate descriptor to exercise structural checks beyond
	// the immutable fixture hashes. No statements or signature data involved.
	for name, pair := range map[string][2]string{
		"other subject":        {m.ManifestDigest, m.IndexDigest},
		"other predicate":      {m.PredicateDigest, m.ManifestDigest},
		"wrong subject size":   {"1241", "1242"},
		"wrong predicate size": {"22237", "22238"},
		"other type":           {"application/vnd.in-toto+json", "application/octet-stream"},
		"wrong version":        {"provenance/v1", "provenance/v2"},
		"duplicate":            {`"schemaVersion":`, `"schemaVersion":2,"schemaVersion":`},
		"extra field":          {`"layers":`, `"verified":true,"layers":`},
		"nonempty config":      {"e30=", "e31="},
	} {
		t.Run(name, func(t *testing.T) {
			raw := bytes.Replace(att, []byte(pair[0]), []byte(pair[1]), 1)
			if bytes.Equal(raw, att) {
				t.Fatal("mutation missed")
			}
			var idx imageIndex
			if !decode(index, &idx) {
				t.Fatal("index")
			}
			copy := m
			copy.AttestationManifestDigest = sum(raw)
			for i, e := range idx.Manifests {
				if e.Digest == m.AttestationManifestDigest {
					idx.Manifests[i].Digest = sum(raw)
					idx.Manifests[i].Size = len(raw)
				}
			}
			if copy.linkedPredicate(idx, leaf, raw) {
				t.Fatal("invalid descriptor accepted")
			}
		})
	}
	var idx imageIndex
	if !decode(index, &idx) {
		t.Fatal("index")
	}
	for i, e := range idx.Manifests {
		if e.Digest == m.AttestationManifestDigest {
			idx.Manifests[i].Annotations[attTarget] = m.IndexDigest
		}
	}
	if m.linkedPredicate(idx, leaf, att) {
		t.Fatal("foreign target")
	}
}

func TestSyncthingPlatformSelection(t *testing.T) {
	m, err := SyncthingSnapshot()
	if err != ErrDigestOnly {
		t.Fatal(err)
	}
	read := func(name string) []byte {
		b, err := syncthingFiles.ReadFile(syncthingDir + name)
		if err != nil {
			t.Fatal(err)
		}
		return b
	}
	lock, index, leaf := read("source.json"), read("index.json.bytes"), read("amd64.json.bytes")
	w := Expected{LockDigest: sum(lock), Release: m.Release, Source: m.Source, Revision: m.Revision, Platform: m.Platform, Service: "syncthing", Tag: m.Tag, Pin: m.Repository + "@" + m.ManifestDigest}
	for name, change := range map[string]func(*Expected){
		"release as tag":     func(c *Expected) { c.Tag = m.Release },
		"tag as release":     func(c *Expected) { c.Release = m.Tag },
		"source drift":       func(c *Expected) { c.Revision = strings.Repeat("a", 40) },
		"wrong repo":         func(c *Expected) { c.Pin = "docker.io/syncthing/syncthing@" + m.ManifestDigest },
		"arm":                func(c *Expected) { c.Platform = "linux/arm64" },
		"attestation as pin": func(c *Expected) { c.Pin = m.Repository + "@" + m.AttestationManifestDigest },
	} {
		t.Run(name, func(t *testing.T) {
			c := w
			change(&c)
			if err := Review(c, lock, index, leaf); err != badLeaf && err != badLock && err != badIndex {
				t.Fatal("unexpected match", err)
			}
		})
	}
	for _, pair := range [][2]string{{"arm64", "amd64"}, {"amd64", "ppc64le"}, {"1241", "1242"}} {
		changed := bytes.Replace(index, []byte(pair[0]), []byte(pair[1]), 1)
		next := bytes.Replace(lock, []byte(m.IndexDigest), []byte(sum(changed)), 1)
		c := w
		c.LockDigest = sum(next)
		if err := Review(c, next, changed, leaf); err != badIndex && err != badLeaf {
			t.Fatal("ambiguous or inconsistent platform", err)
		}
	}
}
