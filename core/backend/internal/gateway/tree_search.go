package gateway

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/url"
	"path"
	"strings"
	"unicode"
	"unicode/utf8"
)

const (
	treePublic    = "/tree-search"
	treePrivate   = "/_internal/tree-search"
	FilesTreePath = "/api/apps/files" + treePublic
)

func validTreeRequest(r *http.Request) bool {
	if !validFilesCheckEnvelope(r, FilesTreePath, 13000) {
		return false
	}
	q, err := url.ParseQuery(r.URL.RawQuery)
	term := q.Get("q")
	return err == nil && len(q) == 4 && q.Get("hidden") == "0" && q.Get("limit") == "100" &&
		duplicatePath(q.Get("path"), false) && utf8.ValidString(term) && len(term) <= 100 &&
		strings.TrimSpace(term) != "" && !strings.ContainsAny(term, "/\\") &&
		!strings.ContainsFunc(term, unicode.IsControl) &&
		!strings.ContainsFunc(term+q.Get("path"), func(r rune) bool { return unicode.Is(unicode.Cf, r) })
}

func treeBody(body []byte, q url.Values) []byte {
	var v struct {
		Root   string `json:"root"`
		Query  string `json:"query"`
		Reason string `json:"reason"`
		Hits   []struct {
			Path string `json:"path"`
			Kind string `json:"kind"`
			Size int64  `json:"size"`
		} `json:"hits"`
	}
	if len(body) > duplicateMaxBody || json.Unmarshal(body, &v) != nil || v.Root != q.Get("path") || v.Query != q.Get("q") || v.Hits == nil || len(v.Hits) > 100 {
		return nil
	}
	switch v.Reason {
	case "":
	case "limit", "unavailable", "unsupported", "changed", "timeout":
		if len(v.Hits) > 0 {
			return nil
		}
	default:
		return nil
	}
	last := ""
	budget := 32 << 10
	remaining := int64(1<<53 - 1)
	files := make(map[string]bool)
	for _, h := range v.Hits {
		budget -= len(h.Path)
		if budget < 0 || h.Path <= last || !strings.HasPrefix(h.Path, v.Root+"/") ||
			!duplicatePath(h.Path, false) ||
			strings.ContainsFunc(h.Path, func(r rune) bool { return unicode.Is(unicode.Cf, r) }) ||
			!strings.Contains(strings.ToLower(path.Base(h.Path)), strings.ToLower(v.Query)) || h.Size < 0 ||
			h.Size > remaining || !(h.Kind == "file" || h.Kind == "directory" && h.Size == 0) {
			return nil
		}
		// The walker can enter 32 directories, then visit regular files.
		// UTF-8 ordering puts every returned ancestor before its descendants.
		depth := 0
		for parent := path.Dir(h.Path); parent != v.Root; parent = path.Dir(parent) {
			depth++
			if depth > 32 || files[parent] {
				return nil
			}
		}
		if h.Kind == "directory" && depth == 32 {
			return nil
		}
		if h.Kind == "file" {
			files[h.Path] = true
		}
		remaining -= h.Size
		last = h.Path
	}
	out, _ := json.Marshal(v)
	if !bytes.Equal(body, out) {
		return nil
	}
	return out
}
