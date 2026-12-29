package platform

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
)

func TestSupplyHTTP(t *testing.T) {
	// As in the archive review boundary, exercise real sessions in Core CI.
	if os.Getenv("USECLOUD_TEST_DATABASE_URL") == "" {
		h := HTTP{}
		w := httptest.NewRecorder()
		r := httptest.NewRequest("GET", "/api/v1/store/candidates/syncthing/evidence/main", nil)
		r.SetPathValue("app", "syncthing")
		r.SetPathValue("service", "main")
		h.supplyEvidence(candidateImage)(w, r)
		if w.Code != 403 {
			t.Fatal(w.Code)
		}
		return
	}
	withCandidateHTTP(t, func(h HTTP, exec func(string)) {
		const path = "/api/v1/store/candidates/syncthing/evidence/main"
		const peer = "192.0.2.185:1234"
		origin := h.Auth.Origin
		var cookie *http.Cookie
		handler := h.Bind(http.NotFoundHandler())
		login := func() {
			req := httptest.NewRequest("POST", origin+"/api/v1/login", strings.NewReader(`{"username":"owner","password":"synthetic-test-only"}`))
			req.RemoteAddr = peer
			req.Header.Set("Origin", origin)
			w := httptest.NewRecorder()
			handler.ServeHTTP(w, req)
			if w.Code != 200 || len(w.Result().Cookies()) != 1 {
				t.Fatal("login", w.Code)
			}
			cookie = w.Result().Cookies()[0]
		}
		ctx := t.Context()
		wantPackages, wantMatches := 31, 2
		call := func(method, url, body string, code int, status string) {
			t.Helper()
			req := httptest.NewRequestWithContext(ctx, method, origin+url, strings.NewReader(body))
			req.RemoteAddr = peer
			req.Header.Set("Origin", origin)
			req.Header.Set("X-Usecloud-Role", "admin")
			req.Header.Set("X-Image-Digest", "private-marker")
			if cookie != nil {
				req.AddCookie(cookie)
			}
			w := httptest.NewRecorder()
			handler.ServeHTTP(w, req)
			raw := w.Body.String()
			if w.Code != code || strings.Contains(raw, "REDACT-ME") || strings.Contains(raw, "private-marker") || strings.Contains(raw, strings.Repeat("a", 64)) {
				t.Fatal("response", w.Code, code)
			}
			if code != 200 {
				if strings.Contains(raw, "manifestDigest") || strings.Contains(raw, "report") {
					t.Fatal("error leaked evidence")
				}
				return
			}
			var v supplyView
			if json.Unmarshal(w.Body.Bytes(), &v) != nil || v.Status != status || v.Origin != "unproven" || w.Header().Get("Cache-Control") != "no-store" {
				t.Fatal(raw)
			}
			id, _ := candidateImage("syncthing", "main")
			if v.imageSubject != id {
				t.Fatal("identity")
			}
			if status == "unknown" {
				if v.Report != nil || strings.Contains(raw, "matchCount") {
					t.Fatal("unexpected counts")
				}
			} else if v.Report == nil || !v.Report.Incomplete || v.Report.MatchCount != wantMatches || v.Report.PackageCount != wantPackages || v.SBOMLink != "matched" {
				t.Fatal(raw)
			}
		}
		get := func(code int, status string) { call("GET", path, "", code, status) }
		get(401, "")
		login()
		get(200, "unknown")
		id, _ := candidateImage("syncthing", "main")
		s := supplySample(id, time.Now())
		f := &fixtureSupply{}
		f.record.Store(&s)
		h.supplySource = f
		handler = h.Bind(http.NotFoundHandler())
		get(200, "available")
		call("GET", path+"?digest=private-marker", "", 400, "")
		call("POST", path, "private-marker", 405, "")
		call("GET", path, "private-marker", 400, "")
		call("HEAD", path, "", 405, "")
		call("GET", path+"/extra", "", 404, "")
		call("GET", strings.Replace(path, "main", "broker", 1), "", 404, "")
		// Run actual parser outputs through the authenticated candidate route.
		for _, pin := range []string{fixtureScan, fixtureIgnored, fixtureUndated} {
			_, parsed, receipt := parsedFixture(t, pin)
			snapshot := projectSupply(id, parsed, receipt)
			f.record.Store(&snapshot)
			wantPackages, wantMatches = 4, 4
			if pin == fixtureIgnored {
				wantMatches = 0
			}
			if pin == fixtureUndated {
				get(200, "unknown")
			} else {
				status := "available"
				if time.Since(*parsed.DatabaseBuilt) > 120*time.Hour {
					status = "stale"
				}
				get(200, status)
			}
			receipt.consumedSBOM = ""
			unpaired := projectSupply(id, parsed, receipt)
			f.record.Store(&unpaired)
			get(200, "unknown")
		}
		wantPackages, wantMatches = 31, 2
		expired := s
		expired.report.DatabaseBuiltAt = time.Now().Add(-121 * time.Hour)
		f.record.Store(&expired)
		get(200, "stale")
		f.record.Store(&s)
		f.during = func() { f.record.Store(nil) }
		get(200, "unknown")
		f.record.Store(&s)
		f.during = func() { replacement := s; f.record.Store(&replacement) }
		get(200, "unknown")
		f.during = nil
		for _, field := range []string{"digest", "revision", "unavailable"} {
			mux := http.NewServeMux()
			n := 0
			mux.Handle(supplyPath, h.supplyEvidence(func(app, service string) (imageSubject, bool) {
				n++
				changed := id
				if n == 2 {
					switch field {
					case "digest":
						changed.ManifestDigest = "sha256:" + strings.Repeat("f", 64)
					case "revision":
						changed.Revision = strings.Repeat("0", 40)
					case "unavailable":
						return imageSubject{}, false
					}
				}
				return changed, true
			}))
			handler = h.Auth.Protect(mux)
			get(409, "")
		}
		handler = h.Bind(http.NotFoundHandler())
		var cancel context.CancelFunc
		ctx, cancel = context.WithCancel(t.Context())
		f.during = cancel
		get(403, "")
		ctx = t.Context()
		f.during = func() { exec("UPDATE sessions SET generation=gen_random_uuid()") }
		get(403, "")
		f.during = func() { exec("UPDATE sessions SET revoked_at=now()") }
		get(403, "")
		login()
		f.during = func() { exec("UPDATE users SET role='user'") }
		get(403, "")
		f.during = func() { t.Fatal("source reached as non-admin") }
		get(403, "")
	})
}
