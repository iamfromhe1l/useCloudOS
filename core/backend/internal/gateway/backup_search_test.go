package gateway

import (
	"encoding/json"
	"fmt"
	"net/http/httptest"
	"strings"
	"testing"
)

const searchURL = "/api/apps/backup/restore?plan=default&source=docs&snapshot=snap&revision=" + compareRevision + "&search=1&q=PRIVATE&file=.&pick=."
const searchJSON = `{"plan":"default","source":"docs","snapshot":"snap","revision":"` + compareRevision + `","query":"PRIVATE","complete":true,"matches":[{"path":"nested/private","kind":"file","size":2}]}`

func TestSearchRequest(t *testing.T) {
	valid := func(u string) bool {
		r := httptest.NewRequest("GET", u, nil)
		return validSearchRequest(r, r.URL.Query())
	}
	if !valid(searchURL) || !valid(strings.Replace(searchURL, "PRIVATE", strings.Repeat("a", 256), 1)) {
		t.Fatal("valid")
	}
	for _, p := range [][2]string{
		{"PRIVATE", "%00"}, {"PRIVATE", "%ff"}, {"PRIVATE", "++"}, {"PRIVATE", strings.Repeat("x", 257)}, {"search=", "%73earch="}, {"q=", "%71="}, {"q=", "Q="}, {"file=.", "file=x"}, {"pick=.", "pick=x"}, {"restore", "%72estore"}, {"docs", "../docs"}, {"docs", ".upload-x"}, {"docs", strings.Repeat("a%2F", 64) + "a"}, {"snap&", "..&"}, {compareRevision, strings.ToUpper(compareRevision)}, {"search=1", "search=0"}, {"search=1", "q=1"}, {"search=1", "search=1&"}, {"plan=default", "plan=x"},
	} {
		if valid(strings.Replace(searchURL, p[0], p[1], 1)) {
			t.Error(p)
		}
	}
	for _, key := range []string{"Range", "Trailer", "If-Range", "If-Match", "If-Modified-Since", "Expect", "Upgrade", "Transfer-Encoding"} {
		r := httptest.NewRequest("GET", searchURL, nil)
		r.Header.Set(key, "")
		if validSearchRequest(r, r.URL.Query()) {
			t.Error(key)
		}
	}
	r := httptest.NewRequest("GET", searchURL, strings.NewReader("x"))
	if validSearchRequest(r, r.URL.Query()) {
		t.Fatal("body")
	}
}

func TestSearchProjection(t *testing.T) {
	q := httptest.NewRequest("GET", searchURL, nil).URL.Query()
	valid := func(body string) bool { return validSearchResponse([]byte(body), q) }
	if !valid(searchJSON) {
		t.Fatal("exact")
	}
	for _, p := range [][2]string{
		{"true", "false"}, {"docs", "else"}, {"snap\"", "else\""}, {"default", "other"}, {"PRIVATE", "private"}, {compareRevision, strings.Repeat("b", 64)}, {`"size":2`, `"size":2,"size":2`}, {`"size":2`, `"size":2,"digest":"secret"`}, {"nested/private", "else"}, {"nested/private", "../private"}, {"nested/private", "private."}, {"nested/private", "nested/.upload-private"}, {"file", "directory"}, {"file", "link"}, {"size", "Size"}, {":2}", ":-1}"}, {":2}", ":2.0}"},
	} {
		if valid(strings.Replace(searchJSON, p[0], p[1], 1)) {
			t.Error(p)
		}
	}
	if valid(searchJSON+" ") || valid(strings.Repeat(" ", maxSearchBody+1)) {
		t.Fatal("framing")
	}
	var report searchReport
	if err := json.Unmarshal([]byte(searchJSON), &report); err != nil {
		t.Fatal(err)
	}
	check := func(want bool, rows ...searchMatch) {
		t.Helper()
		report.Matches = rows
		b, err := json.Marshal(report)
		if err != nil || valid(string(b)) != want {
			t.Fatalf("rows %d want %v", len(rows), want)
		}
	}
	check(false)
	check(true, []searchMatch{}...)
	file := func(name string) searchMatch { return searchMatch{name, "file", 0} }
	check(false, file("private"), file("private"))
	check(false, file("privateZ"), file("privateA"))
	check(false, file("PRIVATE"), file("private"))
	check(false, file("A/private"), file("a/private2"))
	check(false, file("private"), file("private/a"))
	check(false, file("private/a"))
	check(true, searchMatch{"private", "directory", 0}, file("private/a"))
	deep := strings.Repeat("a/", 63) + "private"
	check(true, file(deep))
	check(false, searchMatch{deep, "directory", 0})
	check(false, file("a/"+deep))
	check(true, searchMatch{"private", "file", maxDiffBytes - 1536})
	check(false, searchMatch{"private", "file", maxDiffBytes - 1535})
	check(false, searchMatch{"a/private", "file", maxDiffBytes - 1536})
	check(false, searchMatch{"private", "file", maxDiffBytes}, searchMatch{"private2", "file", 1})
	rows := []searchMatch{}
	for i := range 101 {
		rows = append(rows, file(fmt.Sprintf("%03dprivate", i)))
	}
	check(true, rows[:100]...)
	check(false, rows...)
	for i := range 64 {
		rows[i].Path = fmt.Sprintf("%03d/", i) + strings.Repeat(strings.Repeat("x", 249)+"/", 4) + strings.Repeat("a", 13) + "private"
	}
	check(true, rows[:64]...)
	rows[63].Path += "x"
	check(false, rows[:64]...)
	for _, tc := range []struct {
		term, name string
		want       bool
	}{{"Σ", "ς", true}, {"K", "K", true}, {"ss", "ß", false}, {"é", "é", false}, {"É", "é", true}, {".*", "file", false}, {".*", "f.*x", true}} {
		q.Set("q", tc.term)
		report.Query = tc.term
		check(tc.want, file(tc.name))
	}
}
