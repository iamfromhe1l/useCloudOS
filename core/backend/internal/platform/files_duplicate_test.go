package platform

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"usecloudos/backend/internal/appmanager"
	"usecloudos/backend/internal/database"
)

func TestDuplicateInsightsRequiresAuthentication(t *testing.T) {
	h := HTTP{Manager: &appmanager.Manager{}, Database: &database.Database{}}
	handler := h.Bind(http.NotFoundHandler())
	for _, route := range []string{
		"duplicate-insights?path=Photos&hidden=0",
		"integrity?path=Photos%2Fa.jpg&size=42&modifiedAt=2026-01-01T00%3A00%3A00Z&hidden=0",
	} {
		r := httptest.NewRequest("GET", "http://localhost/api/apps/files/"+route, nil)
		r.Header.Set("X-Usecloud-User", "owner")
		r.Header.Set("X-Usecloud-Permissions", "storage.shared.read")
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		if w.Code != 401 || w.Header().Get("Cache-Control") != "no-store" {
			t.Fatal("unprotected Files response", route, w.Code)
		}
	}
}
