//go:build linux

package platform

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestPublisherListReadFailure(t *testing.T) {
	withCandidateHTTP(t, func(h HTTP, exec func(string)) {
		handler := h.Bind(http.NotFoundHandler())
		origin := h.Auth.Origin
		login := httptest.NewRequest("POST", origin+"/api/v1/login", strings.NewReader(`{"username":"owner","password":"synthetic-test-only"}`))
		// Use a distinct synthetic peer: the login limiter is shared across fixtures.
		login.RemoteAddr = "192.0.2.193:1234"
		login.Header.Set("Origin", origin)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, login)
		cookies := rec.Result().Cookies()
		if len(cookies) != 1 {
			t.Fatal("login", rec.Code)
		}
		check := func(status int, body string) {
			t.Helper()
			req := httptest.NewRequest("GET", origin+"/api/v1/publishers", nil)
			req.RemoteAddr = login.RemoteAddr
			req.AddCookie(cookies[0])
			w := httptest.NewRecorder()
			handler.ServeHTTP(w, req)
			if w.Code != status || strings.TrimSpace(w.Body.String()) != body {
				t.Fatalf("publisher list: got %d (%d bytes), want %d with exact body", w.Code, w.Body.Len(), status)
			}
		}
		check(200, `{"publishers":[]}`)
		exec("ALTER TABLE publisher_keys RENAME TO saved_keys")
		// Force the first row past the server output buffer before division by zero.
		exec(`CREATE VIEW publisher_keys AS
SELECT id::text AS key_id, 'fixture'::text AS publisher_id, publisher_name,
       repeat('private-',4096) || (1/(2-id)) AS public_key, true AS trusted, NULL::timestamptz AS revoked_at
FROM (SELECT id, id::text AS publisher_name FROM generate_series(1,2) t(id) ORDER BY publisher_name OFFSET 0) ordered`)
		rows, err := h.Database.Pool.Query(t.Context(), "SELECT key_id,publisher_id,publisher_name,public_key,trusted,revoked_at IS NOT NULL FROM publisher_keys ORDER BY publisher_name")
		if err != nil {
			t.Fatal(err)
		}
		defer rows.Close()
		if !rows.Next() || rows.Next() || rows.Err() == nil {
			t.Fatal("fixture must yield exactly one row then fail")
		}
		check(503, `{"error":{"code":"TRUST_UNAVAILABLE","message":"Trust store unavailable"}}`)
		exec("DROP VIEW publisher_keys")
		exec("ALTER TABLE saved_keys RENAME TO publisher_keys")
		check(200, `{"publishers":[]}`)
	})
}
