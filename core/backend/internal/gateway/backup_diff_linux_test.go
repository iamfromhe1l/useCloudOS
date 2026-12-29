package gateway

import (
	"encoding/json"
	"fmt"
	"net/http/httptest"
	"strings"
	"testing"
)

const nextRevision = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
const diffURL = "/api/apps/backup/restore?diff=1&plan=default&source=docs&from=A&fromRevision=" + compareRevision + "&to=B&toRevision=" + nextRevision + "&file=.&pick=."
const diffJSON = `{"plan":"default","source":"docs","from":"A","fromRevision":"` + compareRevision + `","to":"B","toRevision":"` + nextRevision + `","complete":true,"summary":{"added":1,"removed":1,"changed":1,"typeChanged":1,"unchanged":0},"changes":[{"path":"a","status":"added","toKind":"directory","toSize":0},{"path":"b","status":"removed","fromKind":"file","fromSize":1},{"path":"c","status":"changed","fromSize":1,"toSize":1},{"path":"private","status":"typeChanged","fromKind":"directory","fromSize":0,"toKind":"file","toSize":0}]}`

func TestDiffQuery(t *testing.T) {
	for _, url := range []string{
		diffURL, diffURL + "&", diffURL + "&snapshot=X", diffURL + "&diff=1",
		strings.Replace(diffURL, "diff=1", "diff=0", 1),
		strings.Replace(diffURL, "to=B", "to=A", 1),
		strings.Replace(diffURL, nextRevision, compareRevision, 1),
		strings.Replace(diffURL, nextRevision, strings.ToUpper(nextRevision), 1),
		strings.Replace(diffURL, "docs", "../etc", 1),
		strings.Replace(diffURL, "pick=.", "pick=x", 1),
		strings.Replace(diffURL, "file=.", "file=x", 1),
		strings.Replace(diffURL, "docs", strings.Repeat("x", 8192), 1),
	} {
		r := httptest.NewRequest("GET", url, nil)
		if validDiffRequest(r, r.URL.Query()) != (url == diffURL) {
			t.Fatal("incorrect query decision", len(url))
		}
	}
	for _, name := range []string{"Range", "If-None-Match", "If-Range", "Upgrade", "Expect", "Trailer"} {
		r := httptest.NewRequest("GET", diffURL, nil)
		r.Header.Add(name, "")
		if validDiffRequest(r, r.URL.Query()) {
			t.Fatal(name)
		}
	}
	r := httptest.NewRequest("GET", diffURL, strings.NewReader("x"))
	if validDiffRequest(r, r.URL.Query()) {
		t.Fatal("body")
	}
}

func TestDiffProjection(t *testing.T) {
	q := httptest.NewRequest("GET", diffURL, nil).URL.Query()
	if !validDiffResponse([]byte(diffJSON), q) {
		t.Fatal("valid projection")
	}
	for _, m := range [][2]string{
		{`"complete":true`, `"complete":false`},
		{`"complete":true`, `"complete":true,"complete":true`},
		{`"source"`, `"Source"`},
		{`"source"`, `"hash":"private","source"`},
		{"docs", "outside"},
		{compareRevision, nextRevision},
		{`"A"`, `"B"`},
		{`"added":1`, `"added":0`},
		{`"unchanged":0`, `"unchanged":9998`},
		{`"unchanged":0`, `"unchanged":-1`},
		{`"a"`, `"b"`},
		{`"a"`, `"B"`},
		{`"a"`, `"z"`},
		{`"a"`, `"../private"`},
		{`"a"`, `"/host"`},
		{`"directory"`, `"link"`},
		{`"toSize":0`, `"toSize":1`},
		{`"fromSize":1`, `"fromSize":-1`},
		{`"fromSize":1`, `"fromSize":1073741825`},
		{`"fromSize":1`, `"fromSize":null`},
		{`"status":"changed"`, `"status":"changed","fromKind":"file"`},
		{`"toKind":"file"`, `"toKind":"directory"`},
		{`"added"`, `"unexpected"`},
		{"}]", "}] "},
	} {
		b := strings.Replace(diffJSON, m[0], m[1], 1)
		if b == diffJSON || validDiffResponse([]byte(b), q) {
			t.Fatal(m)
		}
	}
	var report diffReport
	if err := json.Unmarshal([]byte(diffJSON), &report); err != nil {
		t.Fatal(err)
	}
	for _, n := range []int{0, 256, 257} {
		report.Summary = diffCounts{Added: n, Unchanged: 10000 - n}
		report.Changes = []diffChange{}
		size := int64(4096)
		for i := 0; i < n; i++ {
			report.Changes = append(report.Changes, diffChange{Path: fmt.Sprintf("%03d/%s", i, strings.Repeat("x", 252)), Status: "added", ToKind: "file", ToSize: &size})
		}
		b, _ := json.Marshal(report)
		if validDiffResponse(b, q) != (n <= 256) {
			t.Fatal(n)
		}
		if n == 256 {
			report.Changes[0].Path += "x"
			b, _ = json.Marshal(report)
			if validDiffResponse(b, q) {
				t.Fatal("name budget")
			}
		}
	}
}

func mixedDiffSizes(added, removed, before, after, converted int64) string {
	return fmt.Sprintf(`{"plan":"default","source":"docs","from":"A","fromRevision":"%s","to":"B","toRevision":"%s","complete":true,"summary":{"added":1,"removed":1,"changed":1,"typeChanged":1,"unchanged":0},"changes":[`+
		`{"path":"a","status":"added","toKind":"file","toSize":%d},`+
		`{"path":"b","status":"removed","fromKind":"file","fromSize":%d},`+
		`{"path":"c","status":"changed","fromSize":%d,"toSize":%d},`+
		`{"path":"private","status":"typeChanged","fromKind":"directory","fromSize":0,"toKind":"file","toSize":%d}]}`,
		compareRevision, nextRevision, added, removed, before, after, converted)
}

func TestDiffCombinedSizes(t *testing.T) {
	q := httptest.NewRequest("GET", diffURL, nil).URL.Query()
	const quarter = 1 << 28
	for _, tc := range []struct {
		name, body string
		want       bool
	}{
		{"exact", mixedDiffSizes(quarter, quarter, quarter, quarter-1, 1), true},
		{"one-over", mixedDiffSizes(quarter, quarter, quarter, quarter, 1), false},
		{"single-change-over", mixedDiffSizes(0, 0, 1<<30, 1, 0), false},
		{"empty-change", mixedDiffSizes(1, 1, 0, 0, 1), false},
		{"to-empty", mixedDiffSizes(0, 0, 1, 0, 0), true},
		{"from-empty", mixedDiffSizes(0, 0, 0, 1, 0), true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if validDiffResponse([]byte(tc.body), q) != tc.want {
				t.Fatal("unexpected size decision")
			}
		})
	}
}
