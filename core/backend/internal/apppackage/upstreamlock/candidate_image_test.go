package upstreamlock

import (
	"encoding/json"
	"io/fs"
	"strings"
	"testing"
)

func TestCandidateImage(t *testing.T) {
	j, ok := JellyfinSnapshot()
	s, sErr := SyncthingSnapshot()
	p, pErr := PaperlessSnapshot()
	if !ok || sErr != ErrDigestOnly || pErr != ErrPaperlessProfile {
		t.Fatal("unexpected snapshot evidence")
	}
	reject := func(app, service string) {
		t.Helper()
		if got, ok := CandidateImage(app, service); ok || got != (ImageSubject{}) {
			t.Fatalf("accepted %q/%q", app, service)
		}
	}
	reject("unknown", "main")
	reject("paperless", "main")
	reject("syncthing", "db")
	reject("jellyfin", "webserver")
	for _, tc := range []struct {
		app, service, version, revision, index string
		files                                  fs.FS
		leaf                                   string
	}{
		{"jellyfin", "main", j.Release, j.Revision, j.IndexDigest, jellyfinFiles, "testdata/jellyfin-12.4/amd64.json.bytes"},
		{"syncthing", "main", s.Release, s.Revision, s.IndexDigest, syncthingFiles, syncthingDir + "amd64.json.bytes"},
		{"paperless", "webserver", p.Release, p.Revision, p.Webserver.IndexDigest, paperlessFiles, paperlessDir + "webserver-amd64.json.bytes"},
		{"paperless", "db", p.Release, p.Revision, p.DB.IndexDigest, paperlessFiles, paperlessDir + "db-amd64.json.bytes"},
		{"paperless", "broker", p.Release, p.Revision, p.Broker.IndexDigest, paperlessFiles, paperlessDir + "broker-amd64.json.bytes"},
	} {
		t.Run(tc.app+"/"+tc.service, func(t *testing.T) {
			raw, err := fs.ReadFile(tc.files, tc.leaf)
			if err != nil {
				t.Fatal(err)
			}
			var m imageManifest
			if !decode(raw, &m) || !digest.MatchString(m.Config.Digest) {
				t.Fatal("invalid leaf fixture")
			}
			got, ok := CandidateImage(tc.app, tc.service)
			want := ImageSubject{tc.app, tc.service, tc.version, tc.revision, sum(raw), "linux/amd64"}
			if !ok || got != want || got.ManifestDigest == tc.index || got.ManifestDigest == m.Config.Digest {
				t.Fatal("wrong candidate subject")
			}
			b, err := json.Marshal(got)
			if err != nil || string(b) != `{"app":"`+tc.app+`","service":"`+tc.service+`","version":"`+tc.version+`","revision":"`+tc.revision+`","manifestDigest":"`+want.ManifestDigest+`","platform":"linux/amd64"}` {
				t.Fatal("changed subject JSON")
			}
			reject(strings.ToUpper(tc.app), tc.service)
			reject(tc.app+" ", tc.service)
			for _, bad := range []string{"", strings.ToUpper(tc.service), tc.service + " ", tc.service + "/", tc.index, m.Config.Digest} {
				reject(tc.app, bad)
			}
		})
	}
}
