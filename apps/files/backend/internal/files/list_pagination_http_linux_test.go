//go:build linux

package files

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestListEntriesPagination(t *testing.T) {
	s, _ := service(t)
	h := s.Handler()
	cases := []struct {
		name       string
		query      string
		want       int
		wantOffset int
		wantLimit  int
	}{
		{"omitted", "", 200, 0, 100},
		{"empty values", "?offset=&limit=", 200, 0, 100},
		{"explicit zero", "?offset=0&limit=0", 200, 0, 100},
		{"valid paging", "?offset=1&limit=50", 200, 1, 50},
		{"limit above 500 defaults", "?limit=501", 200, 0, 100},
		{"malformed offset", "?offset=abc", 400, 0, 0},
		{"malformed limit", "?limit=1.5", 400, 0, 0},
		{"overflow offset", "?offset=99999999999999999999", 400, 0, 0},
		{"overflow limit", "?limit=99999999999999999999", 400, 0, 0},
		{"negative offset", "?offset=-1", 400, 0, 0},
		{"negative limit", "?limit=-1", 400, 0, 0},
		{"offset beyond bound", "?offset=1000001", 400, 0, 0},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, "/entries"+tc.query, nil)
			req.Header.Set("X-Usecloud-User", "user")
			req.Header.Set("X-Usecloud-Permissions", "storage.shared.read")
			rec := httptest.NewRecorder()
			h.ServeHTTP(rec, req)
			if rec.Code != tc.want {
				t.Fatalf("GET /entries%s: got status %d, want %d", tc.query, rec.Code, tc.want)
			}
			if tc.want == http.StatusOK {
				var page struct {
					Offset int `json:"offset"`
					Limit  int `json:"limit"`
				}
				if err := json.Unmarshal(rec.Body.Bytes(), &page); err != nil {
					t.Fatal(err)
				}
				if page.Offset != tc.wantOffset || page.Limit != tc.wantLimit {
					t.Fatalf("GET /entries%s: got offset/limit %d/%d, want %d/%d", tc.query, page.Offset, page.Limit, tc.wantOffset, tc.wantLimit)
				}
			}
		})
	}
}
