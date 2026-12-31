package gateway

import (
	"crypto/sha256"
	"encoding/hex"
	"io/fs"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"unicode"

	"usecloudos/backend/internal/registry"
)

const entryChecksum = "X-Usecloud-Copy-SHA256"
const maxEntryBytes = 8 << 20

// SensitiveRestoreRequest also marks refusals before Auth.Protect as non-cacheable.
func SensitiveRestoreRequest(r *http.Request) bool {
	if r.URL.Path == "/api/apps/backup"+searchInternal || r.URL.Path == "/api/apps/backup"+folderPlanInternal {
		return true
	}
	if r.URL.Path != "/api/apps/backup/restore" {
		return false
	}
	// Avoid parsing an unbounded query before authentication.
	if len(r.URL.RawQuery) > 8192 {
		return true
	}
	q, err := url.ParseQuery(r.URL.RawQuery)
	return err != nil || entryRequested(q) || searchRequested(q) || folderPlanRequested(q)
}

// Only the original single-file copy=1 is eligible for the generic proxy.
// Reject ambiguous spellings before a legacy reader can pick another mode.
func entryRequested(q url.Values) bool {
	for k := range q {
		switch strings.ToLower(strings.TrimSpace(k)) {
		case "entry":
			return true
		case "copy":
			if k != "copy" || len(q[k]) != 1 || q.Get(k) != "1" {
				return true
			}
		}
	}
	return false
}

func entryLength(r *http.Request, q url.Values) (int64, bool) {
	if !restoreFields(r, q, 8) || q.Get("copy") != "entry" || q.Get("file") != "." ||
		!subtreePlan.MatchString(q.Get("plan")) || !subtreeSnapshot.MatchString(q.Get("snapshot")) ||
		!subtreeRevision.MatchString(q.Get("revision")) {
		return 0, false
	}
	for field := range strings.SplitSeq(r.URL.RawQuery, "&") {
		key, _, _ := strings.Cut(field, "=")
		if !q.Has(key) {
			return 0, false
		}
	}
	// Match Backup's entry-copy path rules, including non-NFC filenames.
	name := q.Get("entry")
	full := q.Get("source") + "/" + name
	if len(full) > 4096 || !fs.ValidPath(full) || strings.ContainsAny(full, "\\:%") || strings.IndexFunc(full, unicode.IsControl) >= 0 || strings.Count(name, "/") >= 64 {
		return 0, false
	}
	for part := range strings.SplitSeq(full, "/") {
		if len(part) > 255 || strings.HasPrefix(part, ".upload-") {
			return 0, false
		}
	}
	size, err := strconv.ParseInt(q.Get("size"), 10, 64)
	return size, err == nil && size >= 0 && strconv.FormatInt(size, 10) == q.Get("size")
}

func (g Gateway) backupEntry(w http.ResponseWriter, r *http.Request, q url.Values, pin registry.Application, tr *http.Transport) {
	size, ok := entryLength(r, q)
	const code, message = "ENTRY_UNAVAILABLE", "Saved file unavailable"
	if !ok {
		Error(w, 400, code, message)
		return
	}
	if size > maxEntryBytes {
		Error(w, 413, code, message)
		return
	}
	g.serveStagedRestore(w, r, q, pin, tr, stagedRestore{route: "/restore", media: "application/octet-stream", limit: maxEntryBytes, entrySize: &size, code: code, message: message})
}

func entryDigest(body []byte) string {
	h := sha256.New()
	h.Write([]byte("usecloud-copy-v1\x00"))
	h.Write(body)
	return hex.EncodeToString(h.Sum(nil))
}
