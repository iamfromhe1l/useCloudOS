package appruntime

import "strings"

// ociImagePin is a lexical classifier that recognizes an explicit canonical
// @sha256:<64 lowercase hex> suffix on an OCI image reference. It returns the
// exact sha256:... suffix and true when the reference is pinned, or an empty
// string and false otherwise. It does not parse the general repository-name
// grammar, normalize, resolve tags, or verify the digest against a registry;
// callers must treat the result as untrusted text only.
func ociImagePin(ref string) (string, bool) {
	const maxLen = 512
	const algo = "sha256:"
	const hexLen = 64
	if len(ref) == 0 || len(ref) > maxLen {
		return "", false
	}
	// Reject any byte outside printable non-space ASCII, which also excludes
	// all whitespace, control bytes, and non-ASCII input.
	for i := 0; i < len(ref); i++ {
		if ref[i] < 0x21 || ref[i] > 0x7e {
			return "", false
		}
	}
	if strings.Contains(ref, "://") {
		return "", false
	}
	at := strings.IndexByte(ref, '@')
	if at <= 0 {
		// No separator, or an empty name before it.
		return "", false
	}
	if strings.IndexByte(ref[at+1:], '@') >= 0 {
		return "", false
	}
	suffix := ref[at+1:]
	if len(suffix) != len(algo)+hexLen || !strings.HasPrefix(suffix, algo) {
		return "", false
	}
	for i := len(algo); i < len(suffix); i++ {
		c := suffix[i]
		if (c < '0' || c > '9') && (c < 'a' || c > 'f') {
			return "", false
		}
	}
	return suffix, true
}
