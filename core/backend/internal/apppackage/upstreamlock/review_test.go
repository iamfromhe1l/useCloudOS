package upstreamlock

import (
	"bytes"
	"encoding/json/v2"
	"fmt"
	"strings"
	"testing"
)

type sample struct {
	want              Expected
	lock, index, leaf []byte
}

func (s sample) review() error { return Review(s.want, s.lock, s.index, s.leaf) }

// Recompute all outer commitments after each mutation so a hash error
// cannot accidentally satisfy a structural rejection test.
func fixture(project string, mutateLeaf, mutateIndex, mutateLock func(string) string) sample {
	w := Expected{Release: "v0.0.0-test", Revision: strings.Repeat("a", 40), Source: "https://github.com/example/" + project,
		Platform: "linux/arm64/v8", Service: "web", Tag: "v0.0.0-test"}
	repo := "registry.invalid/example/" + project
	blob := sum([]byte("synthetic"))
	leaf := fmt.Sprintf(`{"schemaVersion":2,"mediaType":%q,
 "config":{"mediaType":"application/vnd.oci.image.config.v1+json","digest":%q,"size":12},
 "layers":[{"mediaType":"application/vnd.oci.image.layer.v1.tar+gzip","digest":%q,"size":34}]}`, imageType, blob, sum([]byte("layer")))
	if mutateLeaf != nil {
		leaf = mutateLeaf(leaf)
	}
	pin := sum([]byte(leaf))
	w.Pin = repo + "@" + pin
	index := fmt.Sprintf(`{"schemaVersion":2,"mediaType":"application/vnd.oci.image.index.v1+json",
 "annotations":{"org.opencontainers.image.source":%q,"org.opencontainers.image.revision":%q,
 "org.opencontainers.image.version":%q,"org.opencontainers.image.repository":%q},
 "manifests":[{"mediaType":%q,"digest":%q,"size":%d,"platform":{"os":"linux","architecture":"arm64","variant":"v8"}}]}`,
		w.Source, w.Revision, w.Tag, repo, imageType, pin, len(leaf))
	if mutateIndex != nil {
		index = mutateIndex(index)
	}
	lock := fmt.Sprintf(`{"release":%q,"revision":%q,"platform":%q,"assets":{"compose.yml":%q},
 "images":{"web":{"repository":%q,"tag":%q,"index":%q}}}`, w.Release, w.Revision, w.Platform, blob, repo, w.Tag, sum([]byte(index)))
	if mutateLock != nil {
		lock = mutateLock(lock)
	}
	w.LockDigest = sum([]byte(lock))
	return sample{w, []byte(lock), []byte(index), []byte(leaf)}
}

func TestOfflineSelection(t *testing.T) {
	for _, project := range []string{"jellyfin", "paperless-ngx", "syncthing"} {
		t.Run(project, func(t *testing.T) {
			s := fixture(project, nil, nil, nil)
			if err := s.review(); err != nil {
				t.Fatal(err)
			}
			for name, f := range map[string]func(*sample){
				"missing release":  func(s *sample) { s.lock = nil },
				"missing index":    func(s *sample) { s.index = nil },
				"missing leaf":     func(s *sample) { s.leaf = nil },
				"release bytes":    func(s *sample) { s.lock = append(s.lock, ' ') },
				"index bytes":      func(s *sample) { s.index = append(s.index, ' ') },
				"leaf bytes":       func(s *sample) { s.leaf = bytes.Replace(s.leaf, []byte("34"), []byte("35"), 1) },
				"index as pin":     func(s *sample) { s.want.Pin = strings.Split(s.want.Pin, "@")[0] + "@" + sum(s.index) },
				"other repository": func(s *sample) { s.want.Pin = "other.invalid/app@" + sum(s.leaf) },
				"other source":     func(s *sample) { s.want.Source += "-other" },
				"other revision":   func(s *sample) { s.want.Revision = strings.Repeat("b", 40) },
				"other release":    func(s *sample) { s.want.Release = "v2" },
				"other tag":        func(s *sample) { s.want.Tag = "latest" },
				"other service":    func(s *sample) { s.want.Service = "db" },
				"other platform":   func(s *sample) { s.want.Platform = "linux/arm64" },
			} {
				t.Run(name, func(t *testing.T) {
					c := s
					f(&c)
					if c.review() == nil {
						t.Fatal("accepted")
					}
				})
			}
		})
	}
}

func replace(old, next string) func(string) string {
	return func(s string) string {
		if !strings.Contains(s, old) {
			panic("fixture drift: " + old)
		}
		return strings.Replace(s, old, next, 1)
	}
}

func TestRehashedEvidence(t *testing.T) {
	if err := fixture("docs", nil, replace(`"size":`, `"size":9`), nil).review(); err != badLeaf {
		t.Fatalf("descriptor size: %v", err)
	}

	for name, f := range map[string]func(string) string{
		"duplicate tag":  replace(`"tag":`, `"ta\u0067":"other","tag":`),
		"missing asset":  replace("sha256:", "sha512:"),
		"other registry": replace("registry.invalid", "another.invalid"),
		"unknown":        replace(`"release":`, `"Release":"extra","release":`),
		"trailing":       func(s string) string { return s + "{}" },
		"oversize":       func(s string) string { return s + strings.Repeat(" ", maxDocument) },
	} {
		t.Run(name, func(t *testing.T) {
			if err := fixture("docs", nil, nil, f).review(); err != badLock {
				t.Fatal(err)
			}
		})
	}
	for name, f := range map[string]func(string) string{
		"schema":           replace(`"schemaVersion":2`, `"schemaVersion":1`),
		"media":            replace("index.v1", "manifest.v1"),
		"descriptor media": replace("manifest.v1", "index.v1"),

		"duplicate architecture": replace(`"architecture":`, `"architecture":"amd64","architecture":`),
		"missing platform":       replace(`"arm64","variant":"v8"`, `"amd64"`),
		"duplicate platform": func(s string) string {
			_, d, _ := strings.Cut(s, `"manifests":[`)
			d = strings.TrimSuffix(d, "]}")
			_, rest, _ := strings.Cut(d, `"digest":"`)
			old, _, _ := strings.Cut(rest, `"`)
			return strings.TrimSuffix(s, "]}") + "," + replace(old, sum([]byte("other")))(d) + "]}"
		},
		"null variant":             replace(`"v8"`, "null"),
		"empty variant":            replace(`"v8"`, `""`),
		"implicit variant":         replace(`,"variant":"v8"`, ""),
		"embedded variant":         replace(`"arm64","variant":"v8"`, `"arm64/v8"`),
		"unrecognized attestation": replace(`"platform":`, `"annotations":{"vnd.docker.reference.type":"attestation-manifest"},"platform":`),
		"source":                   replace("github.com", "github.invalid"),
		"revision":                 replace(strings.Repeat("a", 40), strings.Repeat("b", 40)),
		"missing revision":         replace("image.revision", "image.title"),
		"version":                  replace("v0.0.0-test", "v0.0.1-test"),
		"repository":               replace("registry.invalid", "elsewhere.invalid"),
		"descriptor annotation":    replace(`"platform":`, `"annotations":{"org.opencontainers.image.source":"wrong"},"platform":`),
		"oversized index":          func(s string) string { return s + strings.Repeat(" ", maxDocument) },
	} {
		t.Run(name, func(t *testing.T) {
			if err := fixture("docs", nil, f, nil).review(); err != badIndex {
				t.Fatal(err)
			}
		})
	}
	for name, f := range map[string]func(string) string{
		"leaf schema":    replace(`"schemaVersion":2`, `"schemaVersion":1`),
		"leaf media":     replace("manifest.v1", "index.v1"),
		"config media":   replace("config.v1", "layer.v1"),
		"layer media":    replace("tar+gzip", "tar+unknown"),
		"leaf source":    replace(`"layers":`, `"annotations":{"org.opencontainers.image.source":"other"},"layers":`),
		"duplicate size": replace(`"size":34`, `"size":0,"size":34`),
		"bad digest":     replace("sha256:", "SHA256:"),
		"no layers":      func(s string) string { return strings.Split(s, `"layers":`)[0] + `"layers":[]}` },
		"zero size":      replace(`"size":12`, `"size":0`),
	} {
		t.Run(name, func(t *testing.T) {
			if err := fixture("docs", f, nil, nil).review(); err != badLeaf {
				t.Fatal(err)
			}
		})
	}
}

func TestDocumentBounds(t *testing.T) {
	for name, b := range map[string][]byte{
		"empty":        nil,
		"invalid UTF8": []byte{'"', 255, '"'},
		"oversize":     bytes.Repeat([]byte(" "), maxDocument+1),
		"nested":       []byte("[[[[[[[[[0]]]]]]]]]"),
		"null":         []byte(`{"field":null}`),
	} {
		t.Run(name, func(t *testing.T) {
			var v any
			if decode(b, &v) {
				t.Fatal("invalid document accepted")
			}
		})
	}
}

func TestReleaseKeyCollisions(t *testing.T) {
	for _, tc := range []struct{ collection, key, alias string }{
		{"images", "Web", "web"},
		{"assets", "Compose.yml", "compose.yml"},
	} {
		t.Run(tc.collection, func(t *testing.T) {
			s := fixture("docs", nil, nil, nil)
			var r Release
			if !decode(s.lock, &r) {
				t.Fatal("invalid fixture")
			}
			if tc.collection == "images" {
				r.Images[tc.key] = r.Images[tc.alias]
			} else {
				r.Assets[tc.key] = r.Assets[tc.alias]
			}
			var err error
			s.lock, err = json.Marshal(r)
			if err != nil {
				t.Fatal(err)
			}
			s.want.LockDigest = sum(s.lock)
			if err := s.review(); err != badLock {
				t.Fatalf("case collision: got %v, want invalid lock", err)
			}
		})
	}
}
