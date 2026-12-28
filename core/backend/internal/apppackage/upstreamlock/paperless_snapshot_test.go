package upstreamlock

import (
	"bytes"
	"io/fs"
	"strings"
	"testing"
	"testing/fstest"
)

func paperlessFixture(t *testing.T) fstest.MapFS {
	t.Helper()
	files := fstest.MapFS{}
	entries, err := fs.ReadDir(paperlessFiles, strings.TrimSuffix(paperlessDir, "/"))
	if err != nil || len(entries) != 10 {
		t.Fatal("unexpected capture")
	}
	for _, entry := range entries {
		path := paperlessDir + entry.Name()
		data, err := paperlessFiles.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		files[path] = &fstest.MapFile{Data: data}
	}
	return files
}

func TestPaperlessSnapshot(t *testing.T) {
	m, err := PaperlessSnapshot()
	if err != ErrPaperlessProfile || m.Release != "v3.6.3" || m.Revision != "53e5bf00b0c128b4b97abf112851c0448d22293c" || m.Platform != "linux/amd64" {
		t.Fatal("expected unsupported profile HOLD", err)
	}
	files := paperlessFixture(t)
	get := func(name string) []byte { return files[paperlessDir+name].Data }
	raw := get("source.json")
	var lock Release
	if !decode(raw, &lock) {
		t.Fatal("lock")
	}
	for _, tc := range []struct {
		p                   PaperlessImage
		repo, tag           string
		indexSize, leafSize int
		result              error
	}{
		{m.Webserver, "ghcr.io/paperless-ngx/paperless-ngx", "3.6.3", 1609, 3166, ErrDependencyOnly},
		{m.Broker, "docker.io/valkey/valkey", "9.2.2-alpine", 1216, 1617, ErrDependencyOnly},
		{m.DB, "docker.io/library/postgres", "18.7", 10229, 3251, badIndex},
	} {
		p := tc.p
		t.Run(p.Service, func(t *testing.T) {
			index, leaf := get(p.Service+"-index.json.bytes"), get(p.Service+"-amd64.json.bytes")
			if p.Repository != tc.repo || p.Tag != tc.tag || len(index) != tc.indexSize || len(leaf) != tc.leafSize {
				t.Fatal("service identity")
			}
			w := Expected{LockDigest: paperlessLock, Release: m.Release, Source: m.Source, Revision: m.Revision, Platform: m.Platform, Service: p.Service, Tag: tc.tag, Pin: tc.repo + "@" + p.ManifestDigest}
			if got := Review(w, raw, index, leaf); got != tc.result {
				t.Fatal("generic policy changed", got)
			}
			var linked []byte
			if p.LinkedDigest != "" {
				linked = get(p.Service + "-linked.json.bytes")
			}
			if m.checkImage(p, lock, raw, index, leaf, linked) != nil {
				t.Fatal("invalid control")
			}
			for _, change := range []func(*PaperlessImage){
				func(q *PaperlessImage) { q.Tag = "latest" },
				func(q *PaperlessImage) { q.Repository = tc.repo + "/other" },
				func(q *PaperlessImage) { q.ManifestDigest = p.IndexDigest },
				func(q *PaperlessImage) { q.IndexDigest = p.ManifestDigest },
				func(q *PaperlessImage) { q.LinkedDigest = p.ManifestDigest },
			} {
				q := p
				change(&q)
				if m.checkImage(q, lock, raw, index, leaf, linked) == nil {
					t.Fatal("accepted changed identity")
				}
			}
		})
	}
}

func TestPaperlessEvidenceTampering(t *testing.T) {
	files := paperlessFixture(t)
	deny := func(t *testing.T) {
		t.Helper()
		got, err := reviewPaperless(files)
		if err == nil || err == ErrPaperlessProfile || got != (PaperlessMetadata{}) {
			t.Fatal("partial evidence exposed", err)
		}
	}
	for path, file := range files {
		t.Run(path, func(t *testing.T) {
			delete(files, path)
			deny(t)
			b := bytes.Clone(file.Data)
			b[0] = ' '
			files[path] = &fstest.MapFile{Data: b}
			deny(t)
			files[path] = file
		})
	}
	for _, pair := range [][2]string{{"webserver-index.json.bytes", "broker-index.json.bytes"}, {"db-amd64.json.bytes", "webserver-amd64.json.bytes"}, {"webserver-linked.json.bytes", "db-linked.json.bytes"}} {
		a, b := paperlessDir+pair[0], paperlessDir+pair[1]
		files[a], files[b] = files[b], files[a]
		deny(t)
		files[a], files[b] = files[b], files[a]
	}
	for _, pair := range [][2]string{{"linux/amd64", "linux/arm64"}, {"9.2.2-alpine", "9-alpine"}, {"18.7", "18"}, {"3.6.3", "latest"}, {"broker", "db"}, {"53e5bf00", "53e5bf01"}} {
		f := files[paperlessDir+"source.json"]
		orig := f.Data
		f.Data = bytes.ReplaceAll(orig, []byte(pair[0]), []byte(pair[1]))
		if bytes.Equal(orig, f.Data) {
			t.Fatal("mutation missed")
		}
		deny(t)
		f.Data = orig
	}
}

func TestPaperlessPostgresObservation(t *testing.T) {
	files := paperlessFixture(t)
	leaf := files[paperlessDir+"db-amd64.json.bytes"].Data
	for _, mutate := range []func(*imageIndex){
		func(i *imageIndex) { i.Manifests = append(i.Manifests, i.Manifests[0]) },
		func(i *imageIndex) { i.Manifests[0].Platform.Architecture = "arm64" },
		func(i *imageIndex) { s := "v3"; i.Manifests[0].Platform.Variant = &s },
		func(i *imageIndex) { i.Manifests[0].Size++ },
		func(i *imageIndex) { i.Manifests[0].Digest = i.Manifests[1].Digest },
		func(i *imageIndex) { i.Manifests[0].Annotations[prefix+"version"] = "18" },
		func(i *imageIndex) { delete(i.Manifests[0].Annotations, prefix+"source") },
	} {
		var idx imageIndex
		if !decode(files[paperlessDir+"db-index.json.bytes"].Data, &idx) || !postgresObservation(idx, leaf, sum(leaf)) {
			t.Fatal("invalid control")
		}
		mutate(&idx)
		if postgresObservation(idx, leaf, sum(leaf)) {
			t.Fatal("ambiguous database descriptor")
		}
	}
}

// Descriptor-only assertions. No layer is read, even for in-toto metadata.
func TestPaperlessLinkedDescriptors(t *testing.T) {
	files := paperlessFixture(t)
	for _, service := range []string{"webserver", "db"} {
		var link struct {
			Schema   int    `json:"schemaVersion"`
			Media    string `json:"mediaType"`
			Artifact string `json:"artifactType"`
			Config   struct {
				descriptor
				Data string `json:"data"`
			} `json:"config"`
			Layers []struct {
				descriptor
				Annotations annotations `json:"annotations"`
			} `json:"layers"`
			Subject *descriptor `json:"subject"`
		}
		if !decode(files[paperlessDir+service+"-linked.json.bytes"].Data, &link) || link.Schema != 2 || link.Media != imageType {
			t.Fatal(service)
		}
		leaf := files[paperlessDir+service+"-amd64.json.bytes"].Data
		if service == "webserver" {
			if link.Subject == nil || *link.Subject != (descriptor{imageType, sum(leaf), len(leaf)}) || len(link.Layers) != 1 {
				t.Fatal("web subject")
			}
		} else if link.Subject != nil || len(link.Layers) != 2 {
			t.Fatal("database uses index linkage only")
		}
		layer := link.Layers[len(link.Layers)-1]
		version, want, size := "v1", "sha256:9982f5308eab5bbea64f91b8413759aa6461009f2d5f692816c7e7f4e9c5cf96", 66874
		if service == "db" {
			version, want, size = "v0.2", "sha256:2421cef28c0d5ee5e68f2b164317a937697f8fda5a1544d0db17d9eccbe195e8", 50290
		}
		if layer.descriptor != (descriptor{"application/vnd.in-toto+json", want, size}) || layer.Annotations["in-toto.io/predicate-type"] != "https://slsa.dev/provenance/"+version {
			t.Fatal("unexpected descriptor")
		}
	}
}
