package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"regexp"
	"strings"
	"time"

	"github.com/Masterminds/semver/v3"
	"usecloudos/backend/internal/apppackage"
	"usecloudos/backend/internal/manifest"
)

const pinnedUsage = "usage: usecloud app verify-pinned FILE --app ID --version VERSION --archive-sha256 HEX --content-sha256 HEX --signer-key-id HEX"
const pinnedHelp = pinnedUsage + `
Verify a local signed .usecloud package on Linux without extraction.
Supply all five expectations independently. Use exact SemVer including build metadata.
HEX means 64 lowercase hex digits without a prefix: SHA-256 of the ZIP bytes,
the signed usecloud-content-v1 digest, and SHA-256 of the Ed25519 public key.
Example:
  usecloud app verify-pinned ./example.usecloud --app example --version 1.0.0 \
    --archive-sha256 "$ARCHIVE" --content-sha256 "$CONTENT" --signer-key-id "$KEY_ID"
Use a trusted local filesystem. No publisher trust or installation decision is made.
`

var (
	errPinnedUsage = errors.New(pinnedUsage)
	errPinnedInput = errors.New("verify-pinned: unsupported, invalid or mismatched local package")
	pinHex         = regexp.MustCompile("^[0-9a-f]{64}$")
)

type packagePins struct{ app, version, archive, content, signer string }

func parsePins(args []string) (packagePins, bool) {
	if len(args) != 11 || args[0] == "" || strings.HasPrefix(args[0], "-") {
		return packagePins{}, false
	}
	opts := map[string]string{}
	for i := 1; i < len(args); i += 2 {
		if _, dup := opts[args[i]]; dup {
			return packagePins{}, false
		}
		opts[args[i]] = args[i+1]
	}
	p := packagePins{opts["--app"], opts["--version"], opts["--archive-sha256"], opts["--content-sha256"], opts["--signer-key-id"]}
	if len(p.app) > 63 || !manifest.ValidID(p.app) || len(p.version) > 128 {
		return packagePins{}, false
	}
	v, err := semver.StrictNewVersion(p.version)
	return p, err == nil && v.String() == p.version && pinHex.MatchString(p.archive) && pinHex.MatchString(p.content) && pinHex.MatchString(p.signer)
}

func verifyPinned(args []string, out io.Writer) error {
	if len(args) == 1 && args[0] == "--help" {
		_, err := io.WriteString(out, pinnedHelp)
		return err
	}
	pins, ok := parsePins(args)
	if !ok {
		return errPinnedUsage
	}
	deadline := time.Now().Add(15 * time.Second)
	// The worker has no output handle. A blocked local read cannot publish
	// a late result, and the one-shot CLI exits on timeout.
	done := make(chan bool, 1)
	go func() {
		data, err := readPinnedFile(args[0], apppackage.MaxArchiveBytes)
		done <- err == nil && pins.matches(data)
	}()
	return emitPinned(done, deadline, out)
}

func emitPinned(done <-chan bool, deadline time.Time, out io.Writer) error {
	timer := time.NewTimer(time.Until(deadline))
	defer timer.Stop()
	select {
	case <-timer.C:
		return errPinnedInput
	case matched := <-done:
		if !matched || !time.Now().Before(deadline) {
			return errPinnedInput
		}
	}
	const success = `{"pins":"matched","signature":"verified","binding":"imported_unverified","trust":"unverified","installation":"not_assessed","admission":"not_assessed"}` + "\n"
	if n, err := io.WriteString(out, success); err != nil || n != len(success) {
		return errors.New("verify-pinned: output failed")
	}
	return nil
}

func (p packagePins) matches(data []byte) bool {
	digest := sha256.Sum256(data)
	if hex.EncodeToString(digest[:]) != p.archive {
		return false
	}
	raw, ok := strictPackageZIP(data)
	if !ok {
		return false
	}
	// Inspect is the existing manifest, content and Ed25519 verifier.
	pkg, err := apppackage.Inspect(data)
	if err != nil || pkg.Signature == nil || pkg.Manifest.Metadata.ID != p.app || pkg.Manifest.Metadata.Version != p.version ||
		pkg.Signature.Digest != p.content || pkg.Signature.KeyID != p.signer {
		return false
	}
	// Require the exact JSON encoding emitted by Sign. Reject duplicate,
	// case-aliased or otherwise ambiguous signature metadata.
	canonical, err := json.Marshal(pkg.Signature)
	return err == nil && bytes.Equal(canonical, raw)
}
