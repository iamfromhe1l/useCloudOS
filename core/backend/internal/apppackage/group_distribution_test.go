package apppackage

import (
	"archive/zip"
	"bytes"
	"crypto/ed25519"
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"os"
	"testing"

	g "usecloudos/backend/internal/manifest/groupcandidate"
)

// Independent review pin for the exact manifest and synthetic upstream revision.
// Covers all service IDs, image references, edges, ports and data declarations.
// Never derive this value from the archive under test.
const reviewedContent = "56fc298f2bc026e3a1fcd7a3e7e2c25c18dc80b45818aef813db58a1f0f6b146"
const fixtureSource = "synthetic/photo-stack@revision-1"

func reviewFixture(data []byte, digest, keyID string) (g.GroupCandidate, error) {
	return reviewGroupArchive(data, digest, keyID, reviewedContent, "group-fixture", "0.1.0")
}

// Inputs are bounded in-memory test fixtures only. The caller supplies its
// own expected key and archive digest, never an identity read from the ZIP.
func reviewGroupArchive(data []byte, digest, keyID, content, id, version string) (g.GroupCandidate, error) {
	var empty g.GroupCandidate
	if fmt.Sprintf("%x", sha256.Sum256(data)) != digest {
		return empty, errors.New("archive mismatch")
	}
	z, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil || len(z.File) != 3 || z.File[0].Name != "manifest.yaml" || z.File[1].Name != "source.txt" || z.File[2].Name != signaturePath {
		return empty, errors.New("unexpected fixture layout")
	}
	sig, err := verifySignature(z)
	if err != nil || sig == nil || sig.KeyID != keyID || sig.PublisherID != "test-only" || sig.PublisherName != "Synthetic fixture" {
		return empty, errors.New("unapproved signature")
	}
	if sig.Digest != content {
		return empty, errors.New("unreviewed source or manifest")
	}
	// Parse the verified entry, never the pre-signing input or another manifest.
	entry, err := z.File[0].Open()
	if err != nil {
		return empty, err
	}
	defer entry.Close()
	raw, err := io.ReadAll(io.LimitReader(entry, 65537))
	if err != nil {
		return empty, err
	}
	candidate, err := g.ParseGroupCandidate(raw)
	if err != nil {
		return empty, err
	}
	if candidate.Metadata.ID != id || candidate.Metadata.Version != version {
		return empty, errors.New("unexpected release")
	}
	return candidate, nil
}

func fixtureInputs(t *testing.T) ([]byte, ed25519.PrivateKey, string) {
	t.Helper()
	raw, err := os.ReadFile("../manifest/groupcandidate/testdata/group-candidate.yaml")
	if err != nil {
		t.Fatal(err)
	}
	key := fixtureSigningKey(t)
	return raw, key, Fingerprint(key.Public().(ed25519.PublicKey))
}

// ReviewedGroupFixture is the sole source of the HTTP test's plan and digest.
// Its ephemeral signer is selected before packaging. No trust store is written.
func ReviewedGroupFixture(t *testing.T) ([]byte, g.GroupCandidate, string) {
	t.Helper()
	raw, key, keyID := fixtureInputs(t)
	data, _ := signFixture(t, raw, []byte(fixtureSource), key, "test-only")
	digest := fmt.Sprintf("%x", sha256.Sum256(data))
	c, err := reviewFixture(data, digest, keyID)
	if err != nil {
		t.Fatal(err)
	}
	return data, c, digest
}

func TestGroupDistributionBinding(t *testing.T) {
	raw, key, keyID := fixtureInputs(t)
	source := []byte(fixtureSource)
	original, signature := signFixture(t, raw, source, key, "test-only")
	reject := func(t *testing.T, data []byte, reason string) {
		t.Helper()
		// Give each replacement its own correct ZIP digest to exercise the
		// independent publisher and signed-content checks.
		c, err := reviewFixture(data, fmt.Sprintf("%x", sha256.Sum256(data)), keyID)
		if err == nil || err.Error() != reason || c.Metadata.ID != "" {
			t.Fatalf("expected %s, got %v / %q", reason, err, c.Metadata.ID)
		}
	}
	if _, err := reviewFixture(original, reviewedContent, keyID); err == nil {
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
	changedSource := []byte("synthetic/photo-stack@revision-2")
	reject(t, fixtureArchive(t, raw, changedSource, signature), "unapproved signature")
	resigned, _ := signFixture(t, raw, changedSource, key, "test-only")
	reject(t, resigned, "unreviewed source or manifest")
	for _, tc := range []struct{ name, from, to string }{
		{"version", "version: 0.1.0", "version: 0.2.0"},
		{"image digest", "sha256:bbbb", "sha256:cccc"},
		{"image repository", "fixture/database@", "other/database@"},
		{"dependency", "dependsOn: [database]", "dependsOn: []"},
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
