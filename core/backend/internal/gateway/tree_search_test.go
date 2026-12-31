package gateway

import (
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
