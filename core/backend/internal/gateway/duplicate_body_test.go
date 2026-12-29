package gateway

import (
	"net/http/httptest"
	"strings"
	"testing"
)

const duplicateURL = "/api/apps/files/duplicate-insights?path=Photos&hidden=0"
const duplicateJSON = `{"path":"Photos","hidden":false,"complete":true,"totals":{"files":2,"duplicateBytes":12,"groups":[{"size":12,"paths":["Photos/a","Photos/b"]}]}}`
const partialJSON = `{"path":"Photos","hidden":false,"complete":false,"reason":"changed"}`

func TestDuplicateWire(t *testing.T) {
	r := httptest.NewRequest("GET", duplicateURL, nil)
	valid := func(s string) bool { return duplicateBody([]byte(s), r.URL.Query()) != nil }
	if !validDuplicateRequest(r) || !valid(duplicateJSON) || !valid(partialJSON) || !valid(`{"path":"Photos","hidden":false,"complete":true,"totals":{"files":0,"duplicateBytes":0,"groups":[]}}`) {
		t.Fatal("valid wire")
	}
	for _, pair := range [][2]string{
		{`"hidden":false,`, ""}, {`"path":`, `"path":"Photos","path":`}, {`"hidden":false`, `"hidden":true`},
		{`"Photos"`, `"Elsewhere"`}, {"Photos/b", "Photos/a"}, {"Photos/b", "Photos/a/b"}, {"Photos/b", "Photos2/b"},
		{"Photos/b", "Photos/.upload-x"}, {"Photos/b", "Photos/.b"}, {"Photos/b", "Photos/../b"}, {"Photos/b", "Photos/%2F"},
		{"Photos/b", "Photos/" + strings.Repeat("a/", 33) + "b"},
		{`"files":2`, `"files":1`}, {`"files":2`, `"files":1001`}, {`"size":12`, `"size":9223372036854775807`},
		{`"size":12`, `"size":0`}, {`"duplicateBytes":12`, `"duplicateBytes":24`}, {`"size":12`, `"digest":"private","size":12`},
		{`"complete":true`, `"complete":false,"reason":"limit"`}, {`"complete":true`, `"complete":true,"reason":"limit"`},
	} {
		if valid(strings.Replace(duplicateJSON, pair[0], pair[1], 1)) {
			t.Errorf("invalid response accepted %q", pair)
		}
	}
	for _, s := range []string{duplicateJSON + "\n", strings.Repeat(" ", duplicateMaxBody+1), strings.Replace(partialJSON, "changed", "raw", 1), strings.Replace(partialJSON, "false", "true", 1)} {
		if valid(s) {
			t.Error("invalid response")
		}
	}
	for _, raw := range []string{"", "path=", "path=.", "path=..", "path=%2Fa", "path=a%2F..", "path=.a", "path=a&hidden=2", "path=a&path=b", "path=a&&hidden=1", "path=a&%68idden=1&hidden=0", "path=a&role=admin", "path=%00", "path=a;b", "path=%ff", "path=%zz", "path=a%5Cb", "path=%252e"} {
		r.URL.RawQuery = raw
		if validDuplicateRequest(r) {
			t.Error(raw)
		}
	}
	r.URL.RawQuery = "path=.folder%2Fa&hidden=1"
	if !validDuplicateRequest(r) {
		t.Fatal("explicit hidden")
	}
	r.Header.Set("Range", "bytes=1-")
	if validDuplicateRequest(r) {
		t.Fatal("partial request")
	}
}
