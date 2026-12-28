package apppackage

import (
	"crypto/ed25519"
	"crypto/sha256"
	"fmt"
	"os"
	"testing"
)

// Synthetic signer side. Establish pins before passing the archive to review.
func ManagedPairEvidence(t *testing.T) GroupEvidence {
	t.Helper()
	raw, err := os.ReadFile("../manifest/groupcandidate/testdata/group-candidate.yaml")
	if err != nil {
		t.Fatal(err)
	}
	key := fixtureSigningKey(t)
	source := []byte("synthetic pair")
	content, err := canonicalDigest(groupZip(t, fixtureArchive(t, raw, source, nil)))
	if err != nil {
		t.Fatal(err)
	}
	archive, _ := signFixture(t, raw, source, key, "test-only")
	evidence, err := ReviewGroupEvidence(archive, fmt.Sprintf("%x", sha256.Sum256(archive)), content, Fingerprint(key.Public().(ed25519.PublicKey)))
	if err != nil {
		t.Fatal(err)
	}
	return evidence
}
