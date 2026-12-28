package apppackage

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
)

// GroupEvidence binds exact manifest bytes to the reviewed source lock and
// archive signature. It is not a Package, cannot extract files and confers
// no trust. In particular Inspect still rejects managed-oci-group.
type GroupEvidence struct {
	manifest  string
	digest    string
	signature Signature
}

// Declaration returns copies so a modified candidate cannot subsequently be
// presented under the original signature.
func (e GroupEvidence) Declaration() ([]byte, string, Signature) {
	return []byte(e.manifest), e.digest, e.signature
}

// ReviewGroupEvidence compares an offline fixture with independent review
// pins. Never derive the expected values from the archive under review.
// Only the existing three-entry review layout is supported.
func ReviewGroupEvidence(data []byte, digest, content, keyID string) (GroupEvidence, error) {
	var empty GroupEvidence
	if len(data) > 1<<20 || fmt.Sprintf("%x", sha256.Sum256(data)) != digest {
		return empty, errors.New("archive mismatch")
	}
	z, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil || len(z.File) != 3 || z.File[0].Name != "manifest.yaml" || z.File[1].Name != "source.txt" || z.File[2].Name != signaturePath {
		return empty, errors.New("unexpected fixture layout")
	}
	for _, f := range z.File {
		if !f.Mode().IsRegular() || f.UncompressedSize64 == 0 || f.UncompressedSize64 > 65536 {
			return empty, errors.New("invalid group review entry")
		}
	}
	sig, err := verifySignature(z)
	if err != nil || sig == nil || sig.KeyID != keyID {
		return empty, errors.New("unapproved signature")
	}
	if sig.Digest != content {
		return empty, errors.New("unreviewed source or manifest")
	}
	entry, err := z.File[0].Open()
	if err != nil {
		return empty, err
	}
	defer entry.Close()
	raw, err := io.ReadAll(io.LimitReader(entry, 65537))
	if err != nil || len(raw) > 65536 {
		return empty, errors.New("invalid group declaration")
	}
	return GroupEvidence{manifest: string(raw), digest: digest, signature: *sig}, nil
}
