package upstreamlock

import (
	"testing"
	"testing/fstest"
)

func TestJellyfinSnapshot(t *testing.T) {
	m, ok := JellyfinSnapshot()
	if !ok || m.Release != "v12.4" || m.Tag != "12.4" || m.Repository != "ghcr.io/jellyfin/jellyfin" || m.Revision != "83d0d0e7f76e23e2e085c8ff67d28b772d35967d" {
		t.Fatal("unexpected metadata")
	}
	files := fstest.MapFS{}
	for _, file := range []string{"source.json", "release.json", "index.json.bytes", "amd64.json.bytes"} {
		name := "testdata/jellyfin-12.4/" + file
		b, err := jellyfinFiles.ReadFile(name)
		if err != nil {
			t.Fatal(err)
		}
		files[name] = &fstest.MapFile{Data: b}
	}
	if got, ok := verifyJellyfin(files); !ok || got != m {
		t.Fatal("fixture differs")
	}
	for name, f := range files {
		delete(files, name)
		if got, ok := verifyJellyfin(files); ok || got != (JellyfinMetadata{}) {
			t.Fatal("missing", name)
		}
		for _, b := range [][]byte{[]byte("{"), append([]byte(" "), f.Data...), make([]byte, maxDocument+1)} {
			files[name] = &fstest.MapFile{Data: b}
			if got, ok := verifyJellyfin(files); ok || got != (JellyfinMetadata{}) {
				t.Fatal("changed", name)
			}
		}
		files[name] = f
	}
}
