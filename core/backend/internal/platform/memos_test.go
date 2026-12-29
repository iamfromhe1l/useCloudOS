//go:build linux

package platform

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"usecloudos/backend/internal/apppackage/upstreamlock"
)

func TestMemosCandidateHTTP(t *testing.T) {
	const peer = "192.0.2.183:1234"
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
			req.Header["Accept"] = []string{"application/json"}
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
			if want != 404 && w.Header().Get("Cache-Control") != "no-store" {
				t.Fatal("cacheable evidence")
			}
			if want != 200 && (strings.Contains(raw, "ghcr.io") || strings.Contains(raw, "private-marker") || strings.Contains(raw, "metadata")) {
				t.Fatal("error disclosure")
			}
			return raw
		}
		get := func(code int) string { return call("GET", memosPath, "", origin, code) }
		get(401)
		login()
		raw := get(200)
		// The documented wire contract pins every public field, including nulls.
		doc, err := os.ReadFile("memos.md")
		if err != nil {
			t.Fatal(err)
		}
		_, example, ok := strings.Cut(string(doc), "```json\n")
		example, _, end := strings.Cut(example, "\n```")
		var canonical bytes.Buffer
		if !ok || !end || json.Compact(&canonical, []byte(example)) != nil || raw != canonical.String()+"\n" {
			t.Fatal("unexpected candidate schema")
		}
		call("GET", memosPath, "", "https://other.invalid", 403)
		for _, method := range []string{"HEAD", "POST", "PUT", "DELETE"} {
			call(method, memosPath, "", origin, 405)
		}
		for _, suffix := range []string{"?", "?mode=send", "?folder=anything", "?id=1&id=2", "?%zz"} {
			call("GET", memosPath+suffix, "", origin, 400)
		}
		call("GET", memosPath, "{}", origin, 400)
		call("GET", "/api/v1/store/candidates/%6demos", "", origin, 400)
		for _, alias := range []string{memosPath + "/", "/api/v1/store/candidates//memos", "/api/v1/store/candidates/./memos"} {
			call("GET", alias, "", origin, 400)
		}
		call("GET", memosPath+"/install", "", origin, 404)
		unbound := h
		unbound.Database = nil
		handler = unbound.Bind(http.NotFoundHandler())
		get(403)
		handler = router
		exec("UPDATE users SET role='user'")
		get(403)
		exec("UPDATE users SET role='admin'")
		if get(200) != raw {
			t.Fatal("unstable evidence")
		}
		metadata, err := upstreamlock.MemosSnapshot()
		if err != upstreamlock.ErrDigestOnly {
			t.Fatal("metadata unavailable")
		}
		for _, mutate := range []func(*upstreamlock.MemosMetadata){
			func(m *upstreamlock.MemosMetadata) { *m = upstreamlock.MemosMetadata{} },
			func(m *upstreamlock.MemosMetadata) { m.LinkedDigest = "private-marker" },
			func(m *upstreamlock.MemosMetadata) { m.ManifestDigest = m.IndexDigest },
			func(m *upstreamlock.MemosMetadata) { m.License = "private-marker" },
			func(m *upstreamlock.MemosMetadata) { m.Release += "-alternate" },
			func(m *upstreamlock.MemosMetadata) { m.Revision += "x" },
			func(m *upstreamlock.MemosMetadata) { m.Platform = "linux/arm64" },
			func(m *upstreamlock.MemosMetadata) { m.Repository = "private-marker" },
			func(m *upstreamlock.MemosMetadata) { m.Source = "private-marker" },
			func(m *upstreamlock.MemosMetadata) { m.Tag = "latest" },
			func(m *upstreamlock.MemosMetadata) { m.PublishedAt += "x" },
			func(m *upstreamlock.MemosMetadata) { m.IndexDigest += "x" },
		} {
			foreign := metadata
			mutate(&foreign)
			handler = h.Auth.Protect(h.memosEvidence(func() (upstreamlock.MemosMetadata, error) { return foreign, upstreamlock.ErrDigestOnly }))
			if get(503) != "{\"status\":\"unconfirmed\"}\n" {
				t.Fatal("foreign evidence disclosed")
			}
		}
		for _, cause := range []error{nil, upstreamlock.ErrPaperlessProfile, errors.New("private-marker"), fmt.Errorf("private-marker: %w", upstreamlock.ErrDigestOnly)} {
			handler = h.Auth.Protect(h.memosEvidence(func() (upstreamlock.MemosMetadata, error) { return metadata, cause }))
			if get(503) != "{\"status\":\"unconfirmed\"}\n" {
				t.Fatal("unexpected error shape")
			}
		}
		for _, sql := range []string{"UPDATE sessions SET generation=gen_random_uuid()", "UPDATE users SET role='user'", "UPDATE sessions SET expires_at=now()", "UPDATE sessions SET last_seen_at=now()-interval '13 hours'", "UPDATE sessions SET revoked_at=now()"} {
			login()
			handler = h.Auth.Protect(h.memosEvidence(func() (upstreamlock.MemosMetadata, error) {
				exec(sql)
				return upstreamlock.MemosSnapshot()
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
