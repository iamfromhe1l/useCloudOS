//go:build linux

package family

import (
	"encoding/json"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"usecloudos/apps/files/internal/files"
)

func TestFolderDiscovery(t *testing.T) {
	request, _, root := familyRequest(t)
	create := func(name string) string {
		var f FolderView
		if err := json.Unmarshal(request("alex", "POST", "/family/folders", `{"name":"`+name+`"}`, 201).Body.Bytes(), &f); err != nil || f.ID == "" {
			t.Fatal("missing folder")
		}
		return "?folder=" + f.ID
	}
	folder := create("Plans")
	other := create("Private")
	put := func(where, name, body string) {
		request("alex", "PUT", "/family/content"+where+"&path="+url.QueryEscape(name), body, 204)
	}
	put(other, "Отчёт.txt", "private")
	request("alex", "POST", "/family/directories"+folder, `{"path":"Notes"}`, 204)
	put(folder, "Notes/Отчёт.txt", "inside")
	put(folder, ".Отчёт.txt", "hidden")
	put(folder, "unrelated.txt", "Отчёт")
	for i := 0; i < 102; i++ {
		put(folder, fmt.Sprintf("Отчёт %03d.txt", i), "x")
	}
	put(folder, "отчёт.ZIP", "big")
	put(folder, "[.*].txt", "one")
	request("alex", "PUT", "/family/grants"+folder, `{"member":"sam","access":"view"}`, 204)
	list := func(extra string, total int, want ...string) {
		t.Helper()
		rec := request("sam", "GET", "/family/entries"+folder+extra, "", 200)
		var page struct {
			Entries []files.Entry
			Total   int
			Q, Sort string
		}
		if json.Unmarshal(rec.Body.Bytes(), &page) != nil || len(page.Entries) != len(want) || page.Total != total || rec.Header().Get("Cache-Control") != "no-store" {
			t.Fatalf("unexpected page %s", rec.Body)
		}
		params, _ := url.ParseQuery(extra)
		if page.Q != params.Get("q") || page.Sort != params.Get("sort") {
			t.Fatal("unconfirmed filters")
		}
		for i, path := range want {
			if page.Entries[i].Path != path {
				t.Fatalf("%s: %v", extra, page.Entries)
			}
		}
	}
	q := "&q=" + url.QueryEscape("отчёт")
	list(q+"&sort=size&limit=2", 103, "отчёт.ZIP", "Отчёт 000.txt")
	list(q+"&sort=name&offset=100", 103, "Отчёт 100.txt", "Отчёт 101.txt", "отчёт.ZIP")
	list(q+"&sort=type&limit=1", 103, "Отчёт 000.txt")
	list(q+"&sort=modified&path=Notes", 1, "Notes/Отчёт.txt")
	// Newest first, with the equal-time pair split across pages.
	for name, stamp := range map[string]int64{"Отчёт.txt": 1, "a.txt": 1, "b.txt": 2, "c.txt": 2, "z.txt": 3} {
		if name != "Отчёт.txt" {
			put(folder, "Notes/"+name, "x")
		}
		instant := time.Unix(stamp, 0)
		if err := os.Chtimes(filepath.Join(root, strings.TrimPrefix(folder, "?folder="), "Notes", name), instant, instant); err != nil {
			t.Fatal(err)
		}
	}
	const modified = "&sort=modified&path=Notes&limit=2"
	list(modified, 5, "Notes/z.txt", "Notes/b.txt")
	list(modified+"&offset=2", 5, "Notes/c.txt", "Notes/a.txt")
	list(modified+"&offset=4", 5, "Notes/Отчёт.txt")
	list("&q=%5B.*%5D&sort=name", 1, "[.*].txt")
	list("&q=absent&sort=name", 0)
	list("&sort=size&limit=1", 106, "Notes")
	for _, raw := range []string{"q=a&q=b", "%71=x&q=y", "sort=bad", "sort=name&sort=size", "q=%ff", "q=%00", "q=%20", "q=../test", "q=" + strings.Repeat("a", 401), "hidden=1", "root=shared", "folder=x", "path=..", "limit=501", "offset=-1", "offset=0&offset=1", "limit=1;sort=type"} {
		request("sam", "GET", "/family/entries"+folder+"&"+raw, "", 400)
	}
	request("sam", "GET", "/family/entries"+folder+q+"&path=missing", "", 404)
	request("sam", "GET", "/family/entries"+other+q, "", 403)
	request("lea", "GET", "/family/entries"+folder+q, "", 403)
	request("alex", "DELETE", "/family/grants"+folder+"&member=sam", "", 204)
	request("sam", "GET", "/family/entries"+folder+q, "", 403)
}
