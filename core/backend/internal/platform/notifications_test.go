//go:build linux

package platform

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestNotificationsReadFailure(t *testing.T) {
	withCandidateHTTP(t, func(h HTTP, exec func(string)) {
		handler := h.Bind(http.NotFoundHandler())
		origin := h.Auth.Origin
		login := httptest.NewRequest("POST", origin+"/api/v1/login", strings.NewReader(`{"username":"owner","password":"synthetic-test-only"}`))
		// Use a distinct synthetic peer: the login limiter is shared across fixtures.
		login.RemoteAddr = "192.0.2.184:1234"
		login.Header.Set("Origin", origin)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, login)
		cookies := rec.Result().Cookies()
		if len(cookies) != 1 {
			t.Fatal("login", rec.Code)
		}
		check := func(want int, body string) {
			t.Helper()
			req := httptest.NewRequest("GET", origin+"/api/v1/notifications", nil)
			req.RemoteAddr = login.RemoteAddr
			req.AddCookie(cookies[0])
			w := httptest.NewRecorder()
			handler.ServeHTTP(w, req)
			if w.Code != want || strings.TrimSpace(w.Body.String()) != body {
				t.Errorf("notifications: got status %d and %d bytes, want %d with exact response", w.Code, w.Body.Len(), want)
			}
		}
		const empty = `{"notifications":[]}`
		const unavailable = `{"error":{"code":"NOTIFICATIONS_UNAVAILABLE","message":"Notifications unavailable"}}`
		check(200, empty)
		exec("ALTER TABLE notifications RENAME TO saved_notifications")
		check(503, unavailable)
		// The newest row is valid, but evaluating the next message fails during the read.
		exec(`CREATE VIEW notifications AS
SELECT id, NULL::text AS user_id, 'test'::text AS app_id,
       repeat('private-', 4096) || (1 / (id - 1)) AS message, now() AS created_at
FROM generate_series(1,2) AS t(id)`)
		check(503, unavailable)
		exec("DROP VIEW notifications")
		exec("ALTER TABLE saved_notifications RENAME TO notifications")
		check(200, empty)
	})
}
