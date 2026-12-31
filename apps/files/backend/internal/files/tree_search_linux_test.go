package files

import (
	"encoding/json"
	"fmt"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestTreeSearch(t *testing.T) {
	s, root := service(t)
	s.Writable = false
	for _, name := range []string{"Docs/А/Отчёт", "Docs/Б", "Docs/.hidden", "Other"} {
		if err := os.MkdirAll(filepath.Join(root, name), 0700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(root, name, "Отчёт.txt"), []byte("secret"), 0000); err != nil {
			t.Fatal(err)
		}
	}
	q := "path=Docs&hidden=0&limit=100&q=" + url.QueryEscape("отчёт")
	run := func(raw string, status int) treeReport {
		t.Helper()
		r := httptest.NewRequest("GET", treeInternal+"?"+raw, nil)
		r.Header.Set("X-Usecloud-User", "reader")
		if status != 403 {
			r.Header.Set("X-Usecloud-Permissions", "storage.shared.read")
		}
		w := httptest.NewRecorder()
		s.Handler().ServeHTTP(w, r)
		var v treeReport
		if w.Code != status || w.Header().Get("Cache-Control") != "no-store" || strings.Contains(w.Body.String(), "secret") || status == 200 && json.Unmarshal(w.Body.Bytes(), &v) != nil {
			t.Fatal(w.Code, w.Body.String())
		}
		return v
	}
	run(q, 403)
	for _, raw := range []string{q + "&", q + "%E2%80%AE", strings.Replace(q, "Docs", "..", 1), strings.Replace(q, "Docs", "Docs/.hidden", 1), strings.Replace(q, "hidden=0", "hidden=1", 1), q + "&q=x"} {
		run(raw, 400)
	}
	v := run(q, 200)
	if v.Reason != "" || len(v.Hits) != 3 || v.Hits[0].Kind != "directory" || v.Hits[1].Path != "Docs/А/Отчёт/Отчёт.txt" || v.Hits[2].Path != "Docs/Б/Отчёт.txt" || v.Hits[2].Size != 6 {
		t.Fatal(v)
	}
	if empty := run(q+"*", 200); empty.Reason != "" || len(empty.Hits) != 0 {
		t.Fatal(empty)
	}
	if err := os.Symlink("../Other", filepath.Join(root, "Docs/link")); err != nil {
		t.Fatal(err)
	}
	if bad := run(q, 200); bad.Reason == "" || len(bad.Hits) != 0 {
		t.Fatal(bad)
	}
	if err := os.Mkdir(filepath.Join(root, "Many"), 0700); err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 101; i++ {
		if err := os.Mkdir(filepath.Join(root, fmt.Sprintf("Many/Отчёт%d", i)), 0700); err != nil {
			t.Fatal(err)
		}
	}
	if large := run(strings.Replace(q, "Docs", "Many", 1), 200); large.Reason != "limit" || len(large.Hits) != 0 {
		t.Fatal(large)
	}
}
