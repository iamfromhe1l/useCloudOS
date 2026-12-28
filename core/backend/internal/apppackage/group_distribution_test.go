package apppackage

import (
	"bytes"
	"crypto/ed25519"
	"crypto/sha256"
	"errors"
	"fmt"
	"testing"

	g "usecloudos/backend/internal/manifest/groupcandidate"
)

type ReviewedRelease struct {
	Evidence  GroupEvidence
	Archive   []byte
	Candidate g.GroupCandidate
	Signature Signature
	Digest    string
}

// Inputs are bounded in-memory test fixtures only. The caller supplies its
// own expected key and archive digest, never an identity read from the ZIP.
func reviewFixture(data []byte, digest, keyID string) (ReviewedRelease, error) {
	var empty ReviewedRelease
	evidence, err := ReviewGroupEvidence(data, digest, immichContent, keyID)
	if err != nil {
		return empty, err
	}
	raw, _, sig := evidence.Declaration()
	if sig.PublisherID != "test-only" || sig.PublisherName != "Synthetic fixture" {
		return empty, errors.New("unapproved signature")
	}
	candidate, err := g.ParseGroupCandidate(raw)
	if err != nil {
		return empty, err
	}
	if candidate.Metadata.ID != "immich" || candidate.Metadata.Version != "3.4.2" {
		return empty, errors.New("unexpected release")
	}
	return ReviewedRelease{evidence, data, candidate, sig, digest}, nil
}

func TestGroupDistributionBinding(t *testing.T) {
	raw := previewRead(t, previewDir, "candidate.yaml")
	source := previewRead(t, previewDir, "source.json")
	key := fixtureSigningKey(t)
	keyID := Fingerprint(key.Public().(ed25519.PublicKey))
	original, signature := signFixture(t, raw, source, key, "test-only")
	reject := func(t *testing.T, data []byte, reason string) {
		t.Helper()
		// Give each replacement its own correct ZIP digest to exercise the
		// independent publisher and signed-content checks.
		c, err := reviewFixture(data, fmt.Sprintf("%x", sha256.Sum256(data)), keyID)
		if err == nil || err.Error() != reason || c.Candidate.Metadata.ID != "" {
			t.Fatalf("expected %s, got %v / %q", reason, err, c.Candidate.Metadata.ID)
		}
	}
	if _, err := reviewFixture(original, immichContent, keyID); err == nil {
		t.Fatal("content digest accepted as archive digest")
	}
	// Whitespace changes ZIP bytes, leaving the signature and signed content valid.
	repacked := fixtureArchive(t, raw, source, append(signature, '\n'))
	if _, err := reviewFixture(repacked, fmt.Sprintf("%x", sha256.Sum256(repacked)), keyID); err != nil {
		t.Fatal("repack must preserve signed content", err)
	}
	if _, err := reviewFixture(repacked, fmt.Sprintf("%x", sha256.Sum256(original)), keyID); err == nil {
		t.Fatal("repack matched the original ZIP digest")
	}
	foreign, _ := signFixture(t, raw, source, fixtureSigningKey(t), "test-only")
	reject(t, foreign, "unapproved signature")
	renamed, _ := signFixture(t, raw, source, key, "other")
	reject(t, renamed, "unapproved signature")
	changedSource := append(source, 10)
	reject(t, fixtureArchive(t, raw, changedSource, signature), "unapproved signature")
	resigned, _ := signFixture(t, raw, changedSource, key, "test-only")
	reject(t, resigned, "unreviewed source or manifest")
	for _, tc := range []struct{ name, from, to string }{
		{"version", "version: 3.4.2", "version: 3.4.3"},
		{"image digest", "sha256:17ee", "sha256:cccc"},
		{"image repository", "immich-app/postgres@", "other/database@"},
		{"dependency", "dependsOn: [redis, database]", "dependsOn: []"},
		{"service set", "- id: database", "- id: extra\n        image: example.invalid/fixture/extra@sha256:dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd\n      - id: database"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			changed := bytes.Replace(raw, []byte(tc.from), []byte(tc.to), 1)
			if bytes.Equal(changed, raw) {
				t.Fatal("mutation did not apply")
			}
			if _, err := g.ParseGroupCandidate(changed); err != nil {
				t.Fatal("replacement must be structurally valid", err)
			}
			data, _ := signFixture(t, changed, source, key, "test-only")
			reject(t, data, "unreviewed source or manifest")
		})
	}
}

func TestGroupEvidenceBoundaries(t *testing.T) {
	release := ReviewedImmichFixture(t)
	raw, digest, sig := release.Evidence.Declaration()
	expected := bytes.Clone(raw)
	clear(raw)
	clear(release.Archive)
	sig.KeyID = "changed"
	again, got, identity := release.Evidence.Declaration()
	if !bytes.Equal(again, expected) || got != digest || identity != release.Signature {
		t.Fatal("archive or declaration mutation escaped into reviewed evidence")
	}
	key := fixtureSigningKey(t)
	for _, size := range []int{0, 65537} {
		archive, _ := signFixture(t, expected, make([]byte, size), key, "test-only")
		signature, err := verifySignature(groupZip(t, archive))
		if err != nil {
			t.Fatal(err)
		}
		evidence, err := ReviewGroupEvidence(archive, fmt.Sprintf("%x", sha256.Sum256(archive)), signature.Digest, signature.KeyID)
		if err == nil || evidence != (GroupEvidence{}) {
			t.Fatalf("signed source size %d accepted", size)
		}
	}
}
