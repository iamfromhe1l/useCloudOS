package upstreamlock

import (
	"bytes"
	"testing"
	"testing/fstest"
)

func memosFixture(t *testing.T) fstest.MapFS {
	t.Helper()
	files := fstest.MapFS{}
	for _, name := range []string{"release.json", "index.json.bytes", "amd64.json.bytes", "linked.json.bytes"} {
		key := memosDir + name
		raw, err := memosFiles.ReadFile(key)
		if err != nil {
			t.Fatal(err)
		}
		files[key] = &fstest.MapFile{Data: raw}
	}
	return files
}

func TestMemosSnapshot(t *testing.T) {
	m, err := MemosSnapshot()
	if err != ErrDigestOnly || m.Release != "26.11.3" || m.Source != "https://github.com/usememos/memos" ||
		m.Revision != "09a874553a767d0b627c430b896809cf4cf8c3e6" || m.PublishedAt != "2026-11-28T05:54:50Z" ||
		m.License != "MIT" || m.Repository != "ghcr.io/usememos/memos" || m.Tag != m.Release || m.Platform != "linux/amd64" {
		t.Fatal(m, err)
	}
	files := memosFixture(t)
	for name, pin := range map[string]string{"index.json.bytes": m.IndexDigest, "amd64.json.bytes": m.ManifestDigest, "linked.json.bytes": m.LinkedDigest} {
		if sum(files[memosDir+name].Data) != pin {
			t.Fatal(name)
		}
	}
	var idx imageIndex
	if !decode(files[memosDir+"index.json.bytes"].Data, &idx) {
		t.Fatal("index")
	}
	if _, ok := idx.selectImage(Expected{Release: m.Release, Tag: m.Tag, Platform: m.Platform, Source: m.Source, Revision: m.Revision}, m.Repository); ok {
		t.Fatal("unannotated index accepted as source evidence")
	}
	if _, ok := CandidateImage("memos", "main"); ok {
		t.Fatal("unexpected supply resolver admission")
	}
}

func TestMemosCorruption(t *testing.T) {
	reject := func(files fstest.MapFS) {
		t.Helper()
		if got, err := reviewMemos(files); err == nil || err == ErrDigestOnly || got != (MemosMetadata{}) {
			t.Fatal(got, err)
		}
	}
	for key := range memosFixture(t) {
		t.Run(key, func(t *testing.T) {
			files := memosFixture(t)
			raw := files[key].Data
			for _, b := range [][]byte{raw[:len(raw)/2], append(bytes.Clone(raw), ' '), bytes.Repeat([]byte("x"), maxDocument+1)} {
				files[key].Data = b
				reject(files)
			}
			delete(files, key)
			reject(files)
		})
	}
	for _, tc := range []struct{ file, old, next string }{
		{"release.json", "26.11.3", "v26.11.3"},
		{"release.json", `"tag": "26.11.3"`, `"tag": "stable"`},
		{"release.json", "09a87455", "00a87455"},
		{"release.json", "https://github.com/usememos", "https://github.com/other"},
		{"release.json", "ghcr.io/usememos", "ghcr.io/other"},
		{"release.json", "MIT", "unknown"},
		{"release.json", "{", `{"id":461337761,`},
		{"release.json", "{", `{"extra":true,`},
		{"index.json.bytes", "amd64", "arm64"},
		{"linked.json.bytes", "5466b9cc", "544d36b5"},
		{"linked.json.bytes", "provenance/v1", "provenance/v2"},
	} {
		files := memosFixture(t)
		f := files[memosDir+tc.file]
		b := bytes.Replace(f.Data, []byte(tc.old), []byte(tc.next), 1)
		if bytes.Equal(f.Data, b) {
			t.Fatal(tc)
		}
		f.Data = b
		reject(files)
	}
	files := memosFixture(t)
	files[memosDir+"amd64.json.bytes"] = files[memosDir+"index.json.bytes"]
	reject(files)
}

// Exercise the descriptor checks independently of the outer byte pins.
func TestMemosDescriptorBinding(t *testing.T) {
	m, err := MemosSnapshot()
	if err != ErrDigestOnly {
		t.Fatal(err)
	}
	files := memosFixture(t)
	var idx imageIndex
	var link memosLink
	if !decode(files[memosDir+"index.json.bytes"].Data, &idx) || !decode(files[memosDir+"linked.json.bytes"].Data, &link) {
		t.Fatal("metadata")
	}
	subject := descriptor{imageType, m.ManifestDigest, 1240}
	if !m.observedPair(idx, subject, 838) || !link.matches(subject) {
		t.Fatal("missing pair")
	}
	for _, mutate := range []func([]entry){
		func(e []entry) { e[0].Platform.Architecture = "arm64" },
		func(e []entry) { e[0].Size++ },
		func(e []entry) { e[0].Digest = m.IndexDigest },
		func(e []entry) { e[1].Size-- },
		func(e []entry) {
			e[1].Annotations = annotations{attTarget: m.IndexDigest, attType: "attestation-manifest"}
		},
		func(e []entry) { e[2] = e[0] },
		func(e []entry) { e[3] = e[1] },
	} {
		bad := idx
		bad.Manifests = append([]entry(nil), idx.Manifests...)
		mutate(bad.Manifests)
		if m.observedPair(bad, subject, 838) {
			t.Fatal("inconsistent pair")
		}
	}
	link.Subject.Size++
	if link.matches(subject) {
		t.Fatal("wrong subject size")
	}
	link.Subject = subject
	link.Layers[0].Annotations["in-toto.io/predicate-type"] = "other"
	if link.matches(subject) {
		t.Fatal("wrong predicate")
	}
}
