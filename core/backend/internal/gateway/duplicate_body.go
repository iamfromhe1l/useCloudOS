package gateway

import (
	"bytes"
	"encoding/json"
	"encoding/json/jsontext"
	"net/http"
	"net/url"
	"strings"
	"unicode"
	"unicode/utf8"
)

const (
	// FilesDuplicatePath is also used to suppress caching of pre-gateway denials.
	FilesDuplicatePath = "/api/apps/files" + duplicatePublic
	duplicatePublic    = "/duplicate-insights"
	duplicatePrivate   = "/_internal/duplicate-insights"
	duplicateRead      = "storage.shared.read"
	duplicateMaxBody   = 256 << 10
)

func duplicatePath(name string, hidden bool) bool {
	if len(name) > 4096 || !utf8.ValidString(name) || strings.ContainsAny(name, "\\%") || strings.ContainsFunc(name, unicode.IsControl) {
		return false
	}
	for part := range strings.SplitSeq(name, "/") {
		if part == "" || len(part) > 255 || part == "." || part == ".." || strings.HasPrefix(part, ".upload-") || !hidden && strings.HasPrefix(part, ".") {
			return false
		}
	}
	return true
}

func validDuplicateRequest(r *http.Request) bool {
	if r.Method != "GET" || r.URL.EscapedPath() != FilesDuplicatePath || len(r.URL.RawQuery) > 3*4096+32 || r.ContentLength != 0 || len(r.TransferEncoding) != 0 || len(r.Trailer) != 0 {
		return false
	}
	for _, h := range []string{"Range", "If-Range", "If-Match", "If-None-Match", "If-Modified-Since", "If-Unmodified-Since", "Upgrade", "Expect"} {
		if len(r.Header.Values(h)) != 0 {
			return false
		}
	}
	q, err := url.ParseQuery(r.URL.RawQuery)
	if err != nil || len(q["path"]) != 1 || len(q["hidden"]) > 1 || len(q) != 1+len(q["hidden"]) || strings.Count(r.URL.RawQuery, "&") != len(q)-1 {
		return false
	}
	hidden := q.Get("hidden")
	return (!q.Has("hidden") || hidden == "0" || hidden == "1") && duplicatePath(q.Get("path"), hidden == "1")
}

// The private producer uses json.Marshal. Exact round-trip rejects omitted,
// extra, duplicate or differently cased fields (also inside groups).
func duplicateBody(body []byte, q url.Values) []byte {
	var result struct {
		Path     string `json:"path"`
		Hidden   bool   `json:"hidden"`
		Complete bool   `json:"complete"`
		Reason   string `json:"reason,omitempty"`
		Totals   *struct {
			Files          int   `json:"files"`
			DuplicateBytes int64 `json:"duplicateBytes"`
			Groups         []struct {
				Size  int64    `json:"size"`
				Paths []string `json:"paths"`
			} `json:"groups"`
		} `json:"totals,omitempty"`
	}
	if len(body) > duplicateMaxBody || json.Unmarshal(body, &result) != nil || result.Path != q.Get("path") || result.Hidden != (q.Get("hidden") == "1") || !duplicatePath(result.Path, result.Hidden) {
		return nil
	}
	canonical, err := json.Marshal(result)
	if err != nil || !sameDuplicateJSON(body, canonical) {
		return nil
	}
	t := result.Totals
	if !result.Complete {
		if t == nil && (result.Reason == "limit" || result.Reason == "changed" || result.Reason == "unsupported" || result.Reason == "unavailable") {
			return canonical
		}
		return nil
	}
	if result.Reason != "" || t == nil || t.Files < 0 || t.Files > 1000 || t.Groups == nil || len(t.Groups) > 50 {
		return nil
	}
	seen := make(map[string]bool)
	prefix := result.Path + "/"
	var repeated int64
	var left int64 = 128 << 20
	for _, group := range t.Groups {
		n := len(group.Paths)
		if n < 2 || n > t.Files-len(seen) || group.Size <= 0 || group.Size > left/int64(n) {
			return nil
		}
		left -= group.Size * int64(n)
		repeated += group.Size * int64(n-1)
		for _, name := range group.Paths {
			if !strings.HasPrefix(name, prefix) || !duplicatePath(name, result.Hidden) || strings.Count(name[len(prefix):], "/") > 32 || seen[name] {
				return nil
			}
			seen[name] = true
		}
	}
	for name := range seen {
		for i := len(prefix); i < len(name); i++ {
			if name[i] == '/' && seen[name[:i]] {
				return nil
			}
		}
	}
	if t.DuplicateBytes != repeated {
		return nil
	}
	return canonical
}

// Files may emit paths before size. Compare compact JSON independently of
// object key order without normalizing numbers, names or string escapes.
// Only the typed, re-encoded projection can leave Core.
func sameDuplicateJSON(raw, canonical []byte) bool {
	if bytes.Equal(raw, canonical) {
		return true
	}
	a, b := jsontext.Value(raw), jsontext.Value(bytes.Clone(canonical))
	opts := []jsontext.Options{jsontext.PreserveRawStrings(true), jsontext.ReorderRawObjects(true)}
	return a.Format(opts...) == nil && len(a) == len(raw) && b.Format(opts...) == nil && bytes.Equal(a, b)
}
