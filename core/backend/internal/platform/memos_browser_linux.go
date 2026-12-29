//go:build linux && storebrowser

package platform

import (
	"net/http"

	"usecloudos/backend/internal/apppackage/upstreamlock"
)

// MemosBrowserFault exercises the same protected handler with a fault between
// session checks. No request parameter can choose a fault or supply metadata.
func (h HTTP) MemosBrowserFault(revoke func()) http.Handler {
	return h.Auth.Protect(h.memosEvidence(func() (upstreamlock.MemosMetadata, error) {
		m, err := upstreamlock.MemosSnapshot()
		if revoke == nil {
			m.ManifestDigest = "REDACT-ME"
		} else {
			revoke()
		}
		return m, err
	}))
}
