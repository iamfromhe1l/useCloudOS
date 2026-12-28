// Package upstreamlock compares supplied metadata offline. It cannot authenticate
// a publisher, resolve a tag, or authorize an installation.
package upstreamlock

import (
	"bytes"
	"crypto/sha256"
	"encoding/json/jsontext"
	"encoding/json/v2"
	"errors"
	"fmt"
	"io"
	"regexp"
	"strings"

	"usecloudos/backend/internal/manifest"
)

const maxDocument = 256 << 10

var (
	digest   = regexp.MustCompile(`^sha256:[0-9a-f]{64}$`)
	revision = regexp.MustCompile(`^[0-9a-f]{40}$`)
	tag      = regexp.MustCompile(`^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,127}$`)
	source   = regexp.MustCompile(`^https://github\.com/[a-zA-Z0-9][a-zA-Z0-9-]*/[a-zA-Z0-9][a-zA-Z0-9_.-]*$`)
	// ErrDependencyOnly is still HOLD. A separately tagged dependency matched
	// its descriptors but provided no source and revision evidence.
	ErrDependencyOnly = errors.New("dependency descriptors only: source unproven")
	// ErrDigestOnly is HOLD. Docker Schema 2 binds the selected manifest
	// bytes but cannot bind them to the expected source and revision.
	ErrDigestOnly = errors.New("Docker descriptors matched: source unproven")
	badLock       = errors.New("missing or inconsistent release evidence")
	badIndex      = errors.New("invalid index or ambiguous platform")
	badLeaf       = errors.New("invalid platform manifest or pin")
)

// Expected must come from independent review, never from the bytes under test.
// Pin includes the repository and platform manifest digest.
type Expected struct {
	LockDigest, Release, Source, Revision, Platform string
	Service, Tag, Pin                               string
}

type Image struct {
	Repository string `json:"repository"`
	Tag        string `json:"tag"`
	Index      string `json:"index"`
}

type Release struct {
	Release  string            `json:"release"`
	Revision string            `json:"revision"`
	Platform string            `json:"platform"`
	Assets   map[string]string `json:"assets"`
	Images   map[string]Image  `json:"images"`
}

func sum(b []byte) string { return fmt.Sprintf("sha256:%x", sha256.Sum256(b)) }

// v2 rejects duplicate keys, invalid Unicode and non-exact field names.
// Also reject null (otherwise mapped to zero values) and deep nesting.
func decode(b []byte, out any) bool {
	if len(b) == 0 || len(b) > maxDocument {
		return false
	}
	d := jsontext.NewDecoder(bytes.NewReader(b))
	for {
		token, err := d.ReadToken()
		if err == io.EOF {
			break
		}
		if err != nil || token.Kind() == 'n' || d.StackDepth() > 8 {
			return false
		}
	}
	return json.Unmarshal(b, out, json.RejectUnknownMembers(true)) == nil
}

// Keys are ASCII by construction. Reject aliases within each collection
// without changing exact service lookup or the original spelling.
func validKeys[V any](entries map[string]V) bool {
	if len(entries) == 0 || len(entries) > 32 {
		return false
	}
	seen := make(map[string]bool, len(entries))
	for key := range entries {
		if !tag.MatchString(key) {
			return false
		}
		folded := strings.ToLower(key)
		if seen[folded] {
			return false
		}
		seen[folded] = true
	}
	return true
}

func (r Release) matches(w Expected) bool {
	if !tag.MatchString(w.Release) || w.Release != r.Release || !revision.MatchString(w.Revision) || w.Revision != r.Revision ||
		len(w.Source) > 256 || !source.MatchString(w.Source) || w.Platform != r.Platform || !supported(w.Platform) ||
		!validKeys(r.Images) || !validKeys(r.Assets) {
		return false
	}
	for _, d := range r.Assets {
		if !digest.MatchString(d) {
			return false
		}
	}
	for _, img := range r.Images {
		host, _, _ := strings.Cut(img.Repository, "/")
		if !tag.MatchString(img.Tag) || !strings.Contains(host, ".") || !strings.Contains(img.Repository, "/") ||
			!manifest.NamedImagePin(img.Repository+"@"+img.Index) {
			return false
		}
	}
	img, ok := r.Images[w.Service]
	return ok && img.Tag == w.Tag && manifest.NamedImagePin(w.Pin) && strings.HasPrefix(w.Pin, img.Repository+"@")
}

// Review checks one image. A nil error means metadata consistency only.
func Review(w Expected, lock, index, leaf []byte) error {
	var r Release
	if !decode(lock, &r) || sum(lock) != w.LockDigest || !r.matches(w) {
		return badLock
	}
	img := r.Images[w.Service]
	var idx imageIndex
	if !decode(index, &idx) || sum(index) != img.Index {
		return badIndex
	}
	selected, ok := idx.selectImage(w, img.Repository)
	if !ok {
		return badIndex
	}
	var m imageManifest
	if len(leaf) != selected.Size || sum(leaf) != selected.Digest || w.Pin != img.Repository+"@"+selected.Digest ||
		!decode(leaf, &m) || !m.valid(w, img.Repository, selected.MediaType) {
		return badLeaf
	}
	if selected.MediaType == dockerImage {
		return ErrDigestOnly
	}
	if w.Tag != w.Release {
		return ErrDependencyOnly
	}
	return nil
}
