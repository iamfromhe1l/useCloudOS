package platform

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"usecloudos/backend/internal/appmanager"
	"usecloudos/backend/internal/database"
)

func TestBackupEntryRequiresAuthentication(t *testing.T) {
	h := HTTP{Manager: &appmanager.Manager{}, Database: &database.Database{}}
	handler := h.Bind(http.NotFoundHandler())
	for _, query := range []string{"copy=entry&file=.&entry=a", "%63opy=entry", "copy=entry&entry=%zz", "search=1&q=private&file=.&pick=.", "%73earch=1", "q=private"} {
		r := httptest.NewRequest("GET", "http://localhost/api/apps/backup/restore?"+query, nil)
		r.Header.Set("X-Usecloud-User", "owner")
		r.Header.Set("X-Usecloud-Permissions", "storage.shared.read,background.run")
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		if w.Code != 401 || w.Header().Get("Cache-Control") != "no-store" || w.Header().Get("X-Usecloud-Copy-SHA256") != "" {
			t.Fatal("unprotected entry", w.Code)
		}
	}
}
