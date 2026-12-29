package gateway

import (
	"encoding/json"
	"fmt"
	"net/http/httptest"
	"strings"
	"testing"
)

const folderURL = FilesFolderComparePath + "?left=Photos&right=Photos-copy&hidden=0&mode=content"
const folderEcho = `{"left":"Photos","right":"Photos-copy","hidden":false,"mode":"content",`
const folderIncomplete = folderEcho + `"complete":false,"reason":"changed"}`
const folderJSON = folderEcho + `"complete":true,"summary":{"onlyLeft":1,"onlyRight":1,"sizeChanged":1,"contentChanged":1,"typeChanged":1,"sameContent":1,"sameSize":0,"sameDirectory":1},"differences":[` +
	`{"path":"a","status":"onlyLeft","leftKind":"directory","leftSize":0},` +
	`{"path":"b","status":"onlyRight","rightKind":"file","rightSize":0},` +
	`{"path":"c","status":"sizeChanged","leftSize":0,"rightSize":1},` +
	`{"path":"d","status":"contentChanged","leftSize":1,"rightSize":1},` +
	`{"path":"e","status":"typeChanged","leftKind":"directory","leftSize":0,"rightKind":"file","rightSize":0}]}`

func TestFolderCompareRequest(t *testing.T) {
	valid := func(u string) bool { return validFolderCompareRequest(httptest.NewRequest("GET", u, nil)) }
	if !valid(folderURL) || !valid(FilesFolderComparePath+"?right=.B&left=A%2Fx&mode=metadata&hidden=1") {
		t.Fatal("valid query")
	}
	for _, p := range [][2]string{
		{"left=", "%6ceft="}, {"left=", "Left="}, {"left=Photos", "left="}, {"left=Photos", "left=."}, {"left=Photos", "left=.private"},
		{"right=Photos-copy", "right=Photos"}, {"Photos-copy", "Photos%2Fchild"}, {"left=Photos", "left=Photos-copy/child"},
		{"Photos-copy", "x%2F.."}, {"Photos-copy", "x%252Fy"}, {"Photos-copy", "x%00"}, {"Photos-copy", "x%5Cy"},
		{"Photos-copy", strings.Repeat("x", 256)}, {"hidden=0", "hidden=true"}, {"hidden=0", "mode=content"}, {"&hidden=0", ""},
		{"content", "CONTENT"}, {"content", "content&"}, {"content", "content&extra=x"}, {"mode=content", "mode=%zz"},
	} {
		if valid(strings.Replace(folderURL, p[0], p[1], 1)) {
			t.Fatal(p)
		}
	}
	if valid(FilesFolderComparePath + "?right=.upload-x&left=A&mode=metadata&hidden=1") {
		t.Fatal("upload")
	}
	for _, key := range []string{"Range", "If-None-Match", "If-Range", "If-Modified-Since", "Upgrade", "Trailer", "Expect", "Transfer-Encoding"} {
		r := httptest.NewRequest("GET", folderURL, nil)
		r.Header.Add(key, "")
		if validFolderCompareRequest(r) {
			t.Fatal(key)
		}
	}
	if validFolderCompareRequest(httptest.NewRequest("GET", folderURL, strings.NewReader("body"))) || validFolderCompareRequest(httptest.NewRequest("POST", folderURL, nil)) {
		t.Fatal("body or method")
	}
}

func TestFolderCompareProjection(t *testing.T) {
	q := httptest.NewRequest("GET", folderURL, nil).URL.Query()
	valid := func(s string) bool { return folderCompareBody([]byte(s), q) != nil }
	if !valid(folderJSON) {
		t.Fatal("complete")
	}
	for _, reason := range []string{"limit", "changed", "unsupported", "unavailable"} {
		if !valid(strings.Replace(folderIncomplete, "changed", reason, 1)) {
			t.Fatal(reason)
		}
	}
	for _, p := range [][2]string{
		{`"left":`, `"left":"Photos","left":`}, {`"hidden":false,`, ""}, {`"right":`, `"Right":`}, {"Photos-copy", "other"},
		{"content", "metadata"}, {`"complete":true`, `"complete":false,"reason":"limit"`}, {`"complete":true`, `"complete":true,"reason":"limit"`},
		{`"sameContent":1`, `"sameContent":500`}, {`"sameSize":0`, `"sameSize":1`}, {`"sameDirectory":1`, `"sameDirectory":5000`},
		{`"onlyLeft":1`, `"onlyLeft":0`}, {`"typeChanged":1`, `"typeChanged":9223372036854775807`},
		{`"a"`, `"b"`}, {`"a"`, `"z"`}, {`"a"`, `"../x"`}, {`"a"`, `".hidden"`}, {`"a"`, `".upload-x"`},
		{`"a"`, `"` + strings.Repeat("x/", 33) + `a"`}, {`"a"`, `"/a"`}, {`"a"`, `"a","hash":"private"`},
		{`"directory"`, `"link"`}, {`"leftSize":0`, `"leftSize":1`}, {`"rightSize":0`, `"rightSize":-1`},
		{`"rightSize":0`, `"rightSize":9007199254740992`}, {`"rightSize":0`, `"rightSize":null`},
		{`"onlyLeft","leftKind"`, `"onlyLeft","rightSize":0,"leftKind"`},
		{`"sizeChanged","leftSize":0`, `"sizeChanged","leftSize":1`},
		{`"contentChanged","leftSize":1`, `"contentChanged","leftSize":2`},
		{`"leftSize":1,"rightSize":1`, `"leftSize":0,"rightSize":0`},
		{`"typeChanged","leftKind":"directory"`, `"typeChanged","leftKind":"file"`},
	} {
		b := strings.Replace(folderJSON, p[0], p[1], 1)
		if b == folderJSON || valid(b) {
			t.Fatal(p)
		}
	}
	for _, b := range []string{folderIncomplete + "\n", strings.Replace(folderIncomplete, "changed", "timeout", 1), strings.Replace(folderIncomplete, `"reason"`, `"differences":[],"reason"`, 1), strings.Repeat("x", duplicateMaxBody+1)} {
		if valid(b) {
			t.Fatal("partial")
		}
	}
	q.Set("mode", "metadata")
	if valid(strings.Replace(folderJSON, "content", "metadata", 1)) {
		t.Fatal("content in metadata")
	}
}

func TestFolderCompareBudgets(t *testing.T) {
	q := httptest.NewRequest("GET", folderURL, nil).URL.Query()
	var v folderComparison
	if err := json.Unmarshal([]byte(folderJSON), &v); err != nil {
		t.Fatal(err)
	}
	check := func(want bool) {
		t.Helper()
		body, err := json.Marshal(v)
		if err != nil || (folderCompareBody(body, q) != nil) != want {
			t.Fatal("unexpected budget decision", want)
		}
	}
	rows := []folderDifference{}
	v.Differences = &rows
	v.Summary = &folderSummary{SameContent: 500, SameDirectory: 4500}
	check(true)
	v.Mode = "metadata"
	q.Set("mode", v.Mode)
	check(false)
	v.Summary = &folderSummary{SameSize: 500, SameDirectory: 4500}
	check(true)
	v.Summary.SameDirectory++
	check(false)
	v.Mode = "content"
	q.Set("mode", v.Mode)
	size := int64(128<<20) / 512
	for i := 0; i < 256; i++ {
		rows = append(rows, folderDifference{Path: fmt.Sprintf("%03d/%s", i, strings.Repeat("x", 252)), Status: "contentChanged", LeftSize: &size, RightSize: &size})
	}
	v.Summary = &folderSummary{ContentChanged: 256, SameDirectory: 256}
	check(true)
	size++
	check(false)
	size--
	rows[0].Path += "x"
	check(false)
	for i := range rows {
		rows[i].Path = fmt.Sprintf("%03d", i)
	}
	size = 1
	rows = append(rows, folderDifference{Path: "zzz", Status: "onlyLeft", LeftKind: "file", LeftSize: &size})
	v.Summary.OnlyLeft++
	check(false)
}

func TestFolderCompareTree(t *testing.T) {
	q := httptest.NewRequest("GET", folderURL, nil).URL.Query()
	for _, tc := range []struct {
		path  string
		valid bool
	}{
		{"a/sub", false}, // a is left-only, b was on the right
		{"ab/sub", true},
		{"ab/sub/deep", false}, // only one common directory
	} {
		b := strings.Replace(folderJSON, `"path":"b"`, `"path":"`+tc.path+`"`, 1)
		if (folderCompareBody([]byte(b), q) != nil) != tc.valid {
			t.Fatal(tc.path)
		}
	}
	b := strings.Replace(folderJSON, `"path":"c"`, `"path":"b/child"`, 1)
	if folderCompareBody([]byte(b), q) != nil {
		t.Fatal("file parent")
	}
}

func TestFolderCompareRepresentedBytes(t *testing.T) {
	q := httptest.NewRequest("GET", folderURL, nil).URL.Query()
	// The remaining rows include both sides of contentChanged and the larger side of sizeChanged.
	for _, tc := range []struct {
		size int64
		want bool
	}{{1<<53 - 4, true}, {1<<53 - 3, false}} {
		body := strings.Replace(folderJSON, `"rightSize":0`, fmt.Sprintf(`"rightSize":%d`, tc.size), 1)
		if (folderCompareBody([]byte(body), q) != nil) != tc.want {
			t.Errorf("mixed rows with rightSize %d", tc.size)
		}
	}
}

func TestFolderCompareDepth(t *testing.T) {
	q := httptest.NewRequest("GET", folderURL, nil).URL.Query()
	for _, tc := range []struct {
		key        string
		dir, valid bool
	}{
		{"a", true, false}, {"b", true, false}, {"e", true, false}, {"b", false, true}, {"c", false, true},
	} {
		body := strings.Replace(folderJSON, `"sameDirectory":1`, `"sameDirectory":32`, 1)
		body = strings.Replace(body, `"path":"`+tc.key+`"`, `"path":"`+strings.Repeat(tc.key+"/", 32)+"item"+`"`, 1)
		if tc.key == "b" && tc.dir {
			body = strings.Replace(body, `"rightKind":"file"`, `"rightKind":"directory"`, 1)
		}
		if (folderCompareBody([]byte(body), q) != nil) != tc.valid {
			t.Errorf("path %s directory %t", tc.key, tc.dir)
		}
	}
}
