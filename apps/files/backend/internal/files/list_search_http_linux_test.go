//go:build linux

package files

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"reflect"
	"strconv"
	"strings"
	"testing"
)

func TestEntriesSearchBeforePagination(t *testing.T) {
	s, root := service(t)
	write := func(name string) {
		t.Helper()
		if err := os.WriteFile(filepath.Join(root, name), nil, 0600); err != nil {
			t.Fatal(err)
		}
	}
	for i := 0; i < 105; i++ {
		write(fmt.Sprintf("a-%03d.txt", i))
	}
	for _, name := range []string{"z-Öne.txt", "z-öne.txt", ".öne-hidden", ".upload-öne"} {
		write(name)
	}
	for _, name := range []string{"z-öne Folder", "Nested"} {
		if err := os.Mkdir(filepath.Join(root, name), 0700); err != nil {
			t.Fatal(err)
		}
	}
	write("Nested/öne.txt")
	h := s.Handler()
	for _, tc := range []struct {
		path   string
		hide   string
		offset int
		limit  int
		total  int
		names  []string
	}{
		{"", "0", 0, 2, 3, []string{"z-öne Folder", "z-Öne.txt"}},
		{"", "0", 2, 2, 3, []string{"z-öne.txt"}},
		{"", "1", 0, 9, 4, []string{"z-öne Folder", ".öne-hidden", "z-Öne.txt", "z-öne.txt"}},
		{"Nested", "1", 0, 9, 1, []string{"öne.txt"}},
	} {
		query := url.Values{"path": {tc.path}, "hidden": {tc.hide}, "q": {" ÖNE "}, "offset": {strconv.Itoa(tc.offset)}, "limit": {strconv.Itoa(tc.limit)}}
		req := httptest.NewRequest(http.MethodGet, "/entries?"+query.Encode(), nil)
		req.Header.Set("X-Usecloud-User", "reader")
		req.Header.Set("X-Usecloud-Permissions", "storage.shared.read")
		res := httptest.NewRecorder()
		h.ServeHTTP(res, req)
		var page struct {
			Entries []Entry
			Total   int
		}
		if err := json.Unmarshal(res.Body.Bytes(), &page); err != nil || res.Code != http.StatusOK {
			t.Fatalf("search status=%d body=%s err=%v", res.Code, res.Body, err)
		}
		names := make([]string, 0, len(page.Entries))
		for _, entry := range page.Entries {
			names = append(names, entry.Name)
		}
		if page.Total != tc.total || !reflect.DeepEqual(names, tc.names) {
			t.Fatalf("search %v got %v (total %d), want %v (total %d)", query, names, page.Total, tc.names, tc.total)
		}
	}
}

func TestEntriesRejectInvalidSearch(t *testing.T) {
	s, _ := service(t)
	for _, query := range []string{"q=%", "q=%ff", "q=a%00", "q=a%0Ab", "q=a&q=b", "q=" + strings.Repeat("x", 401)} {
		req := httptest.NewRequest(http.MethodGet, "/entries?"+query, nil)
		req.Header.Set("X-Usecloud-User", "reader")
		req.Header.Set("X-Usecloud-Permissions", "storage.shared.read")
		res := httptest.NewRecorder()
		s.Handler().ServeHTTP(res, req)
		if res.Code != http.StatusBadRequest || !strings.Contains(res.Body.String(), "INVALID_QUERY") {
			t.Fatalf("search with invalid query got %d: %s", res.Code, res.Body)
		}
	}
}
