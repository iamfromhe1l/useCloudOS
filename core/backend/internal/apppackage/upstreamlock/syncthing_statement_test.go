package upstreamlock

import (
	"bytes"
	"strings"
	"testing"
)

func TestSyncthingStatement(t *testing.T) {
	m, err := SyncthingSnapshot()
	if err != ErrDigestOnly {
		t.Fatal(err)
	}
	r, err := compareSyncthingStatement(m, statementFields)
	if err != ErrDigestOnly || r.Subject != m.ManifestDigest || r.Source != m.Source || r.Revision != m.Revision ||
		r.Builder != "https://github.com/syncthing/syncthing/actions/runs/48036166731/attempts/1" ||
		r.Materials != "incomplete" || r.Provenance != "unproven" || r.PublisherSignature != "not-verified" {
		t.Fatal("expected partial evidence and HOLD")
	}
	// Even a matching extract padded to the right size must not pass the raw gate.
	padded := append(bytes.Clone(statementFields), bytes.Repeat([]byte(" "), statementSize-len(statementFields))...)
	for _, b := range [][]byte{nil, statementFields, padded, padded[:statementSize-1], append(bytes.Clone(padded), ' ')} {
		if got, err := ReviewSyncthingStatement(b); err != badStatement || got != (SyncthingStatementReview{}) {
			t.Fatal("accepted substitute")
		}
	}
	for name, pair := range map[string][2]string{
		"subject":        {m.ManifestDigest[7:], strings.Repeat("a", 64)},
		"registry":       {m.Repository, "ghcr.io/someone/syncthing"},
		"platform":       {"linux%2Famd64", "linux%2Farm64"},
		"target":         {`"targetPlatform": "linux/amd64"`, `"targetPlatform": "linux/arm64"`},
		"release":        {"@2.2.0?", "@2.2.1?"},
		"builder":        {"48036166731/attempts/1", "48036166731/attempts/2"},
		"vcs source":     {m.Source, "https://github.com/other/syncthing"},
		"vcs revision":   {`"vcs:revision": "` + m.Revision + `"`, `"vcs:revision": null`},
		"predicate":      {"provenance/v1", "provenance/v0.2"},
		"schema":         {"Statement/v1", "Statement/v0.1"},
		"materials":      {"alpine@latest", "alpine@other"},
		"completeness":   {`"resolvedDependencies": false`, `"resolvedDependencies": true`},
		"duplicate":      {`"_type":`, `"_type":"other","_type":`},
		"unsigned extra": {`"_type":`, `"verified":true,"_type":`},
	} {
		t.Run(name, func(t *testing.T) {
			b := bytes.Replace(statementFields, []byte(pair[0]), []byte(pair[1]), 1)
			if bytes.Equal(b, statementFields) {
				t.Fatal("mutation missed")
			}
			if result, err := compareSyncthingStatement(m, b); err != badStatement || result != (SyncthingStatementReview{}) {
				t.Fatal("accepted mismatch")
			}
		})
	}
	for _, change := range []func(*SyncthingMetadata){
		func(v *SyncthingMetadata) { v.ManifestDigest = v.IndexDigest },
		func(v *SyncthingMetadata) { v.Source += "/fork" },
		func(v *SyncthingMetadata) { v.Revision = strings.Repeat("a", 40) },
		func(v *SyncthingMetadata) { v.Platform = "linux/arm64" },
		func(v *SyncthingMetadata) { v.Tag = "latest" },
	} {
		c := m
		change(&c)
		if _, err := compareSyncthingStatement(c, statementFields); err != badStatement {
			t.Fatal("foreign descriptor")
		}
	}
}

func TestSyncthingStatementBounds(t *testing.T) {
	for _, s := range []string{`{"x":1,"x":2}`, `{}{}`, `{"x":` + strings.Repeat("[", 16) + strings.Repeat("]", 16) + "}", `{}` + strings.Repeat(" ", statementSize), "{\"x\":\"\xff\"}"} {
		if statementObject([]byte(s)) != nil {
			t.Fatal("invalid statement parsed")
		}
	}
}
