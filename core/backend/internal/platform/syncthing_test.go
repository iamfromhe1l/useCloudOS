//go:build linux

package platform

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"reflect"
	"strings"
	"testing"

	"usecloudos/backend/internal/apppackage/upstreamlock"
)

func TestSyncthingCandidateHTTP(t *testing.T) {
	for _, profile := range []string{"application/json", `application/json; profile="syncthing-review-v2"`} {
		t.Run(profile, func(t *testing.T) { runSyncthingHTTP(t, profile) })
	}
}
func runSyncthingHTTP(t *testing.T, profile string) {
	accept := []string{profile}
	// Distinct fixture clients share the process-wide per-peer login limiter.
	peer := "192.0.2.71:1234"
	if profile != "application/json" {
		peer = "192.0.2.72:1234"
	}
	withCandidateHTTP(t, func(h HTTP, exec func(string)) {
		origin := h.Auth.Origin
		router := h.Bind(http.NotFoundHandler())
		handler := router
		var cookie *http.Cookie
		login := func() {
			req := httptest.NewRequest("POST", origin+"/api/v1/login", strings.NewReader(`{"username":"owner","password":"synthetic-test-only"}`))
			req.RemoteAddr = peer
			req.Header.Set("Origin", origin)
			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, req)
			if len(rec.Result().Cookies()) != 1 {
				t.Fatal("login", rec.Code)
			}
			cookie = rec.Result().Cookies()[0]
		}
		call := func(method, path, body, site string, want int) string {
			t.Helper()
			req := httptest.NewRequest(method, origin+path, strings.NewReader(body))
			req.RemoteAddr = peer
			req.Header.Set("Origin", site)
			req.Header["Accept"] = accept
			req.Header.Set("X-Usecloud-Role", "admin")
			if cookie != nil {
				req.AddCookie(cookie)
			}
			w := httptest.NewRecorder()
			handler.ServeHTTP(w, req)
			if w.Code != want {
				t.Fatalf("%s %s: got %d want %d", method, path, w.Code, want)
			}
			raw := w.Body.String()
			if want == 200 && (w.Header().Get("Cache-Control") != "no-store" || !strings.Contains(w.Header().Get("Vary"), "Accept")) {
				t.Fatal("cacheable evidence")
			}
			if want != 200 && (strings.Contains(raw, "ghcr.io") || strings.Contains(raw, "private-marker") || strings.Contains(raw, "metadata")) {
				t.Fatal("error disclosure")
			}
			return raw
		}
		get := func(code int) string { return call("GET", syncthingPath, "", origin, code) }
		get(401)
		login()
		raw := get(200)
		// The documented wire contract pins every public field, including nulls.
		doc, err := os.ReadFile("syncthing.md")
		if err != nil {
			t.Fatal(err)
		}
		_, example, ok := strings.Cut(string(doc), "```json\n")
		example, _, end := strings.Cut(example, "\n```")
		var got, want map[string]any
		if profile != "application/json" {
			example = string(syncReviewExample(t))
		}
		if !ok || !end || json.Unmarshal([]byte(example), &want) != nil || json.Unmarshal([]byte(raw), &got) != nil || !reflect.DeepEqual(got, want) {
			t.Fatal("unexpected candidate schema")
		}
		if profile == "application/json" {
			for _, headers := range [][]string{nil, {"*/*"}, {syncthingReviewProfile + ", application/json"}, {syncthingReviewProfile, syncthingReviewProfile}, {syncthingReviewProfile + ";q=1"}} {
				accept = headers
				if get(200) != raw {
					t.Fatal("legacy shape changed")
				}
			}
			accept = []string{profile}
		}
		call("GET", syncthingPath, "", "https://other.invalid", 403)
		for _, method := range []string{"HEAD", "POST", "PUT", "DELETE"} {
			call(method, syncthingPath, "", origin, 405)
		}
		for _, suffix := range []string{"?", "?mode=send", "?folder=anything"} {
			call("GET", syncthingPath+suffix, "", origin, 400)
		}
		call("GET", syncthingPath, "{}", origin, 400)
		call("GET", syncthingPath+"/install", "", origin, 404)
		exec("UPDATE users SET role='user'")
		get(403)
		exec("UPDATE users SET role='admin'")
		if get(200) != raw {
			t.Fatal("unstable evidence")
		}
		metadata, err := upstreamlock.SyncthingSnapshot()
		if err != upstreamlock.ErrDigestOnly {
			t.Fatal("metadata unavailable")
		}
		if profile != "application/json" {
			handler = h.Auth.Protect(h.syncthingEvidence(func() (upstreamlock.SyncthingMetadata, error) {
				foreign := metadata
				foreign.PredicateDigest = metadata.ManifestDigest
				return foreign, upstreamlock.ErrDigestOnly
			}))
			if get(503) != "{\"status\":\"unconfirmed\"}\n" {
				t.Fatal("foreign evidence disclosed")
			}
		}
		for _, cause := range []error{nil, errors.New("private-marker"), fmt.Errorf("private-marker: %w", upstreamlock.ErrDigestOnly)} {
			handler = h.Auth.Protect(h.syncthingEvidence(func() (upstreamlock.SyncthingMetadata, error) { return metadata, cause }))
			if get(503) != "{\"status\":\"unconfirmed\"}\n" {
				t.Fatal("unexpected error shape")
			}
		}
		for _, sql := range []string{"UPDATE sessions SET generation=gen_random_uuid()", "UPDATE users SET role='user'", "UPDATE sessions SET expires_at=now()", "UPDATE sessions SET last_seen_at=now()-interval '13 hours'", "UPDATE sessions SET revoked_at=now()"} {
			login()
			handler = h.Auth.Protect(h.syncthingEvidence(func() (upstreamlock.SyncthingMetadata, error) {
				exec(sql)
				return upstreamlock.SyncthingSnapshot()
			}))
			get(403)
			exec("UPDATE users SET role='admin'")
		}
		handler = router
		get(401)
		var clean bool
		if err := h.Database.Pool.QueryRow(t.Context(), `SELECT NOT EXISTS(SELECT FROM installed_apps) AND NOT EXISTS(SELECT FROM jobs) AND NOT EXISTS(SELECT FROM trusted_release_pins) AND NOT EXISTS(SELECT FROM app_permissions)`).Scan(&clean); err != nil || !clean {
			t.Fatal("unexpected domain write")
		}
	})
}
