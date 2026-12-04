package buildinfo

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
)

// maxPackageManifestBytes is the largest accepted package manifest size,
// including surrounding whitespace.
const maxPackageManifestBytes = 512

var (
	errPackageManifestRead      = errors.New("buildinfo: cannot read package manifest")
	errPackageManifestTooLarge  = errors.New("buildinfo: package manifest too large")
	errPackageManifestMalformed = errors.New("buildinfo: malformed package manifest")
	errPackageManifestShape     = errors.New("buildinfo: package manifest must be one JSON object with version and commit keys")
	errPackageManifestKey       = errors.New("buildinfo: package manifest has an unexpected key")
	errPackageManifestValue     = errors.New("buildinfo: package manifest has an invalid value")
)

// ParsePackageManifest parses optional informational package metadata from r.
// The input must be exactly one JSON object of at most 512 bytes (including
// ordinary JSON leading/trailing whitespace) with exactly the two required
// string keys "version" and "commit" in any order. Missing, duplicate,
// unknown, or differently spelled keys, invalid values, non-object or
// malformed input, and extra top-level values are rejected. Error messages
// are static and never echo input or reader error text.
func ParsePackageManifest(r io.Reader) (*PackageIdentity, error) {
	if r == nil {
		return nil, errPackageManifestRead
	}
	data, err := io.ReadAll(io.LimitReader(r, maxPackageManifestBytes+1))
	if err != nil {
		return nil, errPackageManifestRead
	}
	if len(data) > maxPackageManifestBytes {
		return nil, errPackageManifestTooLarge
	}

	dec := json.NewDecoder(bytes.NewReader(data))

	tok, err := dec.Token()
	if err != nil {
		return nil, errPackageManifestMalformed
	}
	delim, ok := tok.(json.Delim)
	if !ok || delim != '{' {
		return nil, errPackageManifestShape
	}

	var identity PackageIdentity
	var haveVersion, haveCommit bool
	for dec.More() {
		tok, err := dec.Token()
		if err != nil {
			return nil, errPackageManifestMalformed
		}
		key, ok := tok.(string)
		if !ok {
			return nil, errPackageManifestMalformed
		}
		var value string
		if err := dec.Decode(&value); err != nil {
			return nil, errPackageManifestValue
		}
		switch key {
		case "version":
			if haveVersion {
				return nil, errPackageManifestKey
			}
			haveVersion = true
			identity.Version = value
		case "commit":
			if haveCommit {
				return nil, errPackageManifestKey
			}
			haveCommit = true
			identity.Commit = value
		default:
			return nil, errPackageManifestKey
		}
	}

	tok, err = dec.Token()
	if err != nil {
		return nil, errPackageManifestMalformed
	}
	if delim, ok = tok.(json.Delim); !ok || delim != '}' {
		return nil, errPackageManifestMalformed
	}

	if !haveVersion || !haveCommit {
		return nil, errPackageManifestShape
	}

	// Only ordinary JSON trailing whitespace may follow the object.
	if _, err := dec.Token(); err != io.EOF {
		if err != nil {
			return nil, errPackageManifestMalformed
		}
		return nil, errPackageManifestShape
	}

	if !validPackageVersion(identity.Version) || !validPackageCommit(identity.Commit) {
		return nil, errPackageManifestValue
	}
	return &identity, nil
}
