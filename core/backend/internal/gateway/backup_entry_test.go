package gateway

import (
	"net/http/httptest"
	"strings"
	"testing"
)

const entryURL = "/api/apps/backup/restore?copy=entry&file=.&plan=default&source=docs&entry=nested%2Ffile&size=7&snapshot=snap&revision=" + compareRevision

func TestEntryEnvelope(t *testing.T) {
	valid := func(target string) bool {
		r := httptest.NewRequest("GET", target, nil)
		_, ok := entryLength(r, r.URL.Query())
		return ok
	}
	if !valid(entryURL) {
		t.Fatal("entry")
	}
	for _, p := range [][2]string{
		{"copy=", "%63opy="},
		{"entry=", "%65ntry="},
		{"restore", "%72estore"},
		{"size=7", "size=07"},
		{"size=7", "size=-1"},
		{"file=.", "file=x"},
		{"nested", ".."},
		{"nested", ".upload-x"},
		{"nested", "a%00"},
		{"nested", "a%25"},
		{"nested", strings.Repeat("a%2F", 64) + "a"},
		{"docs", "%2Fbad"},
		{compareRevision, strings.ToUpper(compareRevision)},
		{"snapshot=snap", "snapshot="},
		{"source=docs", "entry=docs"},
	} {
		if valid(strings.Replace(entryURL, p[0], p[1], 1)) {
			t.Error(p)
		}
	}
	for _, key := range []string{"If-Match", "If-Range", "If-None-Match", "If-Modified-Since", "Range", "Expect", "Upgrade", "Trailer", "Transfer-Encoding"} {
		r := httptest.NewRequest("GET", entryURL, nil)
		r.Header.Set(key, "")
		if _, ok := entryLength(r, r.URL.Query()); ok {
			t.Error(key)
		}
	}
	r := httptest.NewRequest("GET", entryURL, strings.NewReader("x"))
	if _, ok := entryLength(r, r.URL.Query()); ok {
		t.Fatal("body")
	}
}
