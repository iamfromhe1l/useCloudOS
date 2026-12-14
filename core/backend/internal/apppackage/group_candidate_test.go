package apppackage

import (
	"archive/zip"
	"bytes"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"os"
	"testing"
	"usecloudos/backend/internal/manifest/groupcandidate"
)

// Construct an in-memory fixture using the exact existing signature format.
// The ordinary Sign/Inspect entry points deliberately reject this declaration.
func groupArchive(t *testing.T, raw, sig []byte) []byte {
	t.Helper()
	return fixtureArchive(t, raw, nil, sig)
}

func fixtureArchive(t *testing.T, raw, source, sig []byte) []byte {
	t.Helper()
	var b bytes.Buffer
	w := zip.NewWriter(&b)
	for _, entry := range []struct {
		name string
		data []byte
	}{
		{"manifest.yaml", raw}, {"source.txt", source}, {signaturePath, sig},
	} {
		if entry.data == nil {
			continue
		}
		f, err := w.Create(entry.name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err = f.Write(entry.data); err != nil {
			t.Fatal(err)
		}
	}
	if err := w.Close(); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

func groupZip(t *testing.T, raw []byte) *zip.Reader {
	t.Helper()
	r, err := zip.NewReader(bytes.NewReader(raw), int64(len(raw)))
	if err != nil {
		t.Fatal(err)
	}
	return r
}

func TestSignedGroupCandidateRemainsUninstallable(t *testing.T) {
	raw, err := os.ReadFile("../manifest/groupcandidate/testdata/group-candidate.yaml")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = groupcandidate.ParseGroupCandidate(raw); err != nil {
		t.Fatal(err)
	}
	unsigned := groupArchive(t, raw, nil)
	if _, err := Inspect(unsigned); err == nil {
		t.Fatal("unsigned candidate admitted")
	}
	if sig, err := verifySignature(groupZip(t, unsigned)); err != nil || sig != nil {
		t.Fatal("unexpected unsigned signature")
	}
	key := fixtureSigningKey(t)
	signed, encoded := signFixture(t, raw, nil, key, "test-only")
	if _, err := Inspect(signed); err == nil {
		t.Fatal("signed candidate admitted by production package inspection")
	}
	changed := bytes.Replace(raw, []byte("internalPort: 8080"), []byte("internalPort: 8081"), 1)
	if bytes.Equal(changed, raw) {
		t.Fatal("fixture field missing")
	}
	if _, err := groupcandidate.ParseGroupCandidate(changed); err != nil {
		t.Fatal("changed declaration not valid:", err)
	}
	if _, err := verifySignature(groupZip(t, groupArchive(t, changed, encoded))); err == nil {
		t.Fatal("modified candidate signature accepted")
	}
}

func fixtureSigningKey(t *testing.T) ed25519.PrivateKey {
	t.Helper()
	_, key, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	return key
}

func signFixture(t *testing.T, raw, source []byte, key ed25519.PrivateKey, publisher string) ([]byte, []byte) {
	t.Helper()
	unsigned := fixtureArchive(t, raw, source, nil)
	pub := key.Public().(ed25519.PublicKey)
	digest, err := canonicalDigest(groupZip(t, unsigned))
	if err != nil {
		t.Fatal(err)
	}
	s := Signature{FormatVersion: 1, Algorithm: "Ed25519", KeyID: Fingerprint(pub),
		PublicKey: base64.StdEncoding.EncodeToString(pub), PublisherID: publisher,
		PublisherName: "Synthetic fixture", Digest: digest}
	s.Value = base64.StdEncoding.EncodeToString(ed25519.Sign(key, signingMessage(s)))
	encoded, err := json.Marshal(s)
	if err != nil {
		t.Fatal(err)
	}
	signed := fixtureArchive(t, raw, source, encoded)
	if actual, err := verifySignature(groupZip(t, signed)); err != nil || actual == nil || actual.KeyID != s.KeyID {
		t.Fatalf("signature integrity: %v", err)
	}
	return signed, encoded
}

// OrdinaryOCIFixture uses the same ZIP layout as the group, without a signature
// or a database-backed publisher lookup. No image is fetched.
func OrdinaryOCIFixture(t *testing.T) []byte {
	t.Helper()
	return groupArchive(t, []byte(`apiVersion: usecloud.io/v1
kind: App
metadata:
  id: ordinary-oci
  name: Ordinary OCI
  version: 0.1.0
  author: Synthetic fixture
platform: {minVersion: 0.1.0, hostVersion: 1}
runtime:
  type: container
  image: example.invalid/fixture/control@sha256:cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc
  internalPort: 8080
navigation: {icon: folder, colorRole: primary}
permissions: []
`), nil)
}
