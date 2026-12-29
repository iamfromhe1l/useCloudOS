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
	r := httptest.NewRequest("GET", "http://localhost/api/apps/files/duplicate-insights?path=Photos&hidden=0", nil)
	r.Header.Set("X-Usecloud-User", "owner")
	r.Header.Set("X-Usecloud-Permissions", "storage.shared.read")
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, r)
	if w.Code != 401 || w.Header().Get("Cache-Control") != "no-store" {
		t.Fatal("unprotected duplicate response", w.Code)
	}
}
