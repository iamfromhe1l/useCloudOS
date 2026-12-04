package platform

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestUpdateHistoryRejectsRequestWithoutAdmin(t *testing.T) {
	w := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodGet, "/api/v1/apps/example/update-history", nil)
	(HTTP{}).updateHistory(w, r)
	if w.Code != http.StatusForbidden {
		t.Fatalf("status = %d", w.Code)
	}
}
