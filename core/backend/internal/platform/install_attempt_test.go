package platform

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"usecloudos/backend/internal/apppackage"
	"usecloudos/backend/internal/auth"
	"usecloudos/backend/internal/registrytest"
)

func TestInstallAttemptAuthorization(t *testing.T) {
	h := HTTP{}
	w := httptest.NewRecorder()
	h.installAttempt(w, httptest.NewRequest("GET", "/", nil))
	if w.Code != 403 || w.Header().Get("Cache-Control") != "no-store" {
		t.Fatal(w.Code)
	}
}
func TestInstallAttemptMustMatchReviewBeforeReservation(t *testing.T) {
	h := HTTP{}
	p := &apppackage.Package{Manifest: registrytest.Manifest(), Digest: strings.Repeat("a", 64)}
	const attempt = "12345678-1234-4abc-8abc-123456789abc"
	for _, q := range []string{"attempt=&confirm=1", "attempt=" + attempt + "&confirm=1", "attempt=" + attempt + "&digest=" + p.Digest, "attempt=" + attempt + "&confirm=1&digest=" + strings.Repeat("b", 64), "attempt=" + attempt + "&attempt=" + attempt + "&confirm=1&digest=" + p.Digest} {
		w := httptest.NewRecorder()
		r := httptest.NewRequest("POST", "http://localhost/api/v1/apps/install?"+q, nil)
		r.RemoteAddr = "127.0.0.1:10000"
		auth.Auth{Development: true}.Protect(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { h.completeInstall(w, r, p, true) })).ServeHTTP(w, r)
		if w.Code != 400 {
			t.Fatal(w.Code)
		}
	}
}
