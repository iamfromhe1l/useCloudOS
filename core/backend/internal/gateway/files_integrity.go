package gateway

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"time"
)

const (
	integrityPublic    = "/integrity"
	integrityPrivate   = "/_internal/integrity"
	FilesIntegrityPath = "/api/apps/files" + integrityPublic
)

func validIntegrityRequest(r *http.Request) bool {
	if !validFilesCheckEnvelope(r, FilesIntegrityPath, 3*4096+128) {
		return false
	}
	q, err := url.ParseQuery(r.URL.RawQuery)
	if err != nil || len(q) != 4 {
		return false
	}
	hidden := q.Get("hidden")
	size, e := strconv.ParseUint(q.Get("size"), 10, 53)
	m, tErr := time.Parse(time.RFC3339Nano, q.Get("modifiedAt"))
	return e == nil && strconv.FormatUint(size, 10) == q.Get("size") && tErr == nil && m.UTC().Format(time.RFC3339Nano) == q.Get("modifiedAt") && (hidden == "0" || hidden == "1") && duplicatePath(q.Get("path"), hidden == "1")
}

var integrityHex = regexp.MustCompile("^[0-9a-f]{64}$")

// Only the private response echoes the selected entry. Never forward the
// socket payload, even when its digest looks well formed.
func integrityBody(body []byte, q url.Values) []byte {
	var v struct {
		Selection string `json:"selection"`
		SHA256    string `json:"sha256"`
	}
	if len(body) > 16<<10 || json.Unmarshal(body, &v) != nil || v.Selection != q.Encode() || !integrityHex.MatchString(v.SHA256) {
		return nil
	}
	canonical, _ := json.Marshal(v)
	if !bytes.Equal(body, canonical) {
		return nil
	}
	return []byte(`{"sha256":"` + v.SHA256 + `"}`)
}
