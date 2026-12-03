//go:build linux

package files

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

func TestListSortTypeAcrossPages(t *testing.T) {
	s, root := service(t)
	for _, name := range []string{"z-folder", "a-folder"} {
		if err := os.Mkdir(filepath.Join(root, name), 0755); err != nil {
			t.Fatal(err)
		}
	}
	for _, name := range []string{"a.txt", "z.PNG", "aa.png", "b.TXT", "README", ".env", "trailing."} {
		if err := os.WriteFile(filepath.Join(root, name), nil, 0644); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Symlink("a.txt", filepath.Join(root, "first-link.TXT")); err != nil {
		t.Fatal(err)
	}

	want := []string{"a-folder", "z-folder", "aa.png", "z.PNG", "a.txt", "b.TXT", ".env", "README", "trailing.", "first-link.TXT"}
	var got []string
	for offset := 0; offset < len(want); offset += 3 {
		entries, total, err := s.List("", "type", true, offset, 3)
		if err != nil || total != len(want) {
			t.Fatalf("page %d: total=%d err=%v", offset, total, err)
		}
		for _, entry := range entries {
			got = append(got, entry.Name)
		}
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("Type sort: got %q; want %q", got, want)
	}

	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/entries?sort=type&hidden=1&offset=2&limit=2", nil)
	req.Header.Set("X-Usecloud-User", "user")
	req.Header.Set("X-Usecloud-Permissions", "storage.shared.read")
	s.Handler().ServeHTTP(rec, req)
	var page struct {
		Entries []Entry `json:"entries"`
		Total   int     `json:"total"`
	}
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /entries: status %d, body %s", rec.Code, rec.Body.String())
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &page); err != nil {
		t.Fatal(err)
	}
	if page.Total != len(want) || len(page.Entries) != 2 || page.Entries[0].Name != "aa.png" || page.Entries[1].Name != "z.PNG" {
		t.Fatalf("GET /entries page = %+v", page)
	}

	entries, _, err := s.List("", "name", false, 0, 3)
	if err != nil || len(entries) != 3 || entries[2].Name != "README" {
		t.Fatalf("Name sort changed: got %+v err=%v", entries, err)
	}
}
