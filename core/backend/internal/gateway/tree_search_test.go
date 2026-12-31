package gateway

import (
	"fmt"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestTreeProjection(t *testing.T) {
	raw := FilesTreePath + "?path=A&q=test&hidden=0&limit=100"
	r := httptest.NewRequest("GET", raw, nil)
	q := r.URL.Query()
	good := `{"root":"A","query":"test","reason":"","hits":[{"path":"A/b/TEST","kind":"file","size":0}]}`
	if !validTreeRequest(r) || treeBody([]byte(good), q) == nil {
		t.Fatal("valid")
	}
	for _, name := range []string{"A/../test", "AB/test", "A/\u202etest", "A/.hidden/test", "A/test/b", "A/.upload-test"} {
		if treeBody([]byte(strings.Replace(good, "A/b/TEST", name, 1)), q) != nil {
			t.Fatal(name)
		}
	}
	for _, key := range []string{"&", "&hidden=1", "&q=x"} {
		if validTreeRequest(httptest.NewRequest("GET", raw+key, nil)) {
			t.Fatal(key)
		}
	}
	if treeBody([]byte(strings.Replace(good, `"reason":""`, `"reason":"limit"`, 1)), q) != nil {
		t.Fatal("partial")
	}
}

func TestTreeBounds(t *testing.T) {
	q := httptest.NewRequest("GET", FilesTreePath+"?path=A/B&q=test&hidden=0&limit=100", nil).URL.Query()
	hit := func(name, kind string, size int64) string {
		return fmt.Sprintf(`{"path":"A/B/%s","kind":"%s","size":%d}`, name, kind, size)
	}
	check := func(want bool, rows ...string) {
		t.Helper()
		body := `{"root":"A/B","query":"` + q.Get("q") + `","reason":"","hits":[` + strings.Join(rows, ",") + `]}`
		if (treeBody([]byte(body), q) != nil) != want {
			t.Errorf("want valid=%t: %s", want, body)
		}
	}
	deep := strings.Repeat("a/", 32)
	check(true, hit(deep+"test", "file", 0))
	check(true, hit(deep[2:]+"test", "directory", 0))
	check(false, hit(deep+"test", "directory", 0))
	check(false, hit(deep+"a/test", "file", 0))
	child := hit("test/x/test", "file", 1)
	check(true, hit("test", "directory", 0), child)
	check(false, hit("test", "file", 0), hit("test-2", "file", 0), child)
	check(true, hit("test", "file", 1<<53-2), hit("test2", "file", 1))
	check(false, hit("test", "file", 1<<53-1), hit("test2", "file", 1))
	for query, name := range map[string]string{"отчёт": "Отчёт.pdf", "οσ": "ΟΣ", "iz": "İZ", "é": "É"} {
		q.Set("q", query)
		check(true, hit(name, "file", 0))
		check(false, hit(name+"/other", "file", 0))
	}
}
