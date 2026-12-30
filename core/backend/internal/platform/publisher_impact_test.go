//go:build linux

package platform

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"usecloudos/backend/internal/appmanager"
	"usecloudos/backend/internal/apppackage"
	"usecloudos/backend/internal/database"
	"usecloudos/backend/internal/events"
	"usecloudos/backend/internal/registry"
	"usecloudos/backend/internal/registrytest"
)

type impactRuntime struct {
	appmanager.Runtime
	stopped []string
}

func (f *impactRuntime) Stop(_ context.Context, a registry.Application) error {
	f.stopped = append(f.stopped, a.Manifest.Metadata.ID)
	if a.Manifest.Metadata.ID == "broken" {
		return errors.New("fixture-private")
	}
	return nil
}
func (*impactRuntime) Status(context.Context, registry.Application) string { return "stopped" }

type impactRepo struct {
	registry.Repository
	replace string
	lost    bool
}

func (f *impactRepo) Get(ctx context.Context, id string) (registry.Application, error) {
	a, e := f.Repository.Get(ctx, id)
	if id == "missing" && f.lost {
		return registry.Application{}, errors.New("fixture-private")
	}
	if id == "replaced" {
		a.PublisherKey = f.replace
	}
	if id == "updated" {
		a.Digest = "new-digest"
	}
	return a, e
}

func TestPublisherImpact(t *testing.T) {
	for _, scenario := range []string{"normal", "logout", "role", "expired", "busy"} {
		t.Run(scenario, func(t *testing.T) { testPublisherImpact(t, scenario) })
	}
}
func testPublisherImpact(t *testing.T, scenario string) {
	withCandidateHTTP(t, func(h HTTP, exec func(string)) {
		ctx := t.Context()
		fake := &impactRuntime{}
		repo := &impactRepo{Repository: h.Database}
		h.Manager.Runtime = fake
		h.Manager.Bus = events.New()
		h.Manager.Repository = repo
		seed := func(s byte) string {
			b := make([]byte, 32)
			b[0] = s
			key := apppackage.Fingerprint(b)
			if err := h.Database.TrustPublisher(ctx, database.Publisher{KeyID: key, PublicKey: base64.StdEncoding.EncodeToString(b), Name: "Fixture", PublisherID: "fixture"}); err != nil {
				t.Fatal(err)
			}
			return key
		}
		key, other := seed(1), seed(2)
		repo.replace = other
		add := func(id, k string) {
			app := registry.Application{Manifest: registrytest.Manifest(), PublisherKey: k, Status: "running", Digest: "digest-" + id}
			app.Manifest.Metadata.ID = id
			if err := h.Database.Save(ctx, app); err != nil {
				t.Fatal(err)
			}
		}
		for _, id := range []string{"working", "broken", "missing", "updated", "replaced"} {
			add(id, key)
		}
		add("unrelated", other)
		handler := h.Bind(http.NotFoundHandler())
		origin := h.Auth.Origin
		var cookie *http.Cookie
		login := func() {
			req := httptest.NewRequest("POST", origin+"/api/v1/login", strings.NewReader(`{"username":"owner","password":"synthetic-test-only"}`))
			req.RemoteAddr = "192.0.2.192:9000"
			req.Header.Set("Origin", origin)
			rec := httptest.NewRecorder()
			handler.ServeHTTP(rec, req)
			if len(rec.Result().Cookies()) != 1 {
				t.Fatal("login", rec.Code)
			}
			cookie = rec.Result().Cookies()[0]
		}
		path := "/api/v1/publishers/" + key + "/impact"
		call := func(method, url, revision string, want int) publisherImpact {
			t.Helper()
			req := httptest.NewRequest(method, origin+url, nil)
			req.Header.Set("Origin", origin)
			if cookie != nil {
				req.AddCookie(cookie)
			}
			if revision != "" {
				req.Header.Set("If-Match", `"`+revision+`"`)
			}
			rec := httptest.NewRecorder()
			handler.ServeHTTP(rec, req)
			if rec.Code != want || rec.Header().Get("Cache-Control") != "no-store" || strings.Contains(rec.Body.String(), "fixture-private") || strings.Contains(rec.Body.String(), "unrelated") {
				t.Fatalf("got %d want %d", rec.Code, want)
			}
			var result publisherImpact
			if want == 200 && json.Unmarshal(rec.Body.Bytes(), &result) != nil {
				t.Fatal("response")
			}
			if want != 200 && strings.Contains(rec.Body.String(), "working") {
				t.Fatal("unexpected app data")
			}
			return result
		}
		call("GET", path, "", 401)
		login()
		preview := call("GET", path, "", 200)
		if preview.Saved || preview.Key != key || len(preview.Apps) != 5 || len(preview.Revision) != 64 || len(fake.stopped) != 0 {
			t.Fatal("preview")
		}
		if scenario != "normal" {
			lock, err := h.Database.Pool.Begin(ctx)
			if err != nil {
				t.Fatal(err)
			}
			defer lock.Rollback(ctx)
			if _, err = lock.Exec(ctx, "SELECT key_id FROM publisher_keys WHERE key_id=$1 FOR UPDATE", key); err != nil {
				t.Fatal(err)
			}
			req := httptest.NewRequest("DELETE", origin+path, nil)
			req.Header.Set("Origin", origin)
			req.Header.Set("If-Match", `"`+preview.Revision+`"`)
			req.AddCookie(cookie)
			done := make(chan *httptest.ResponseRecorder, 1)
			go func() { rec := httptest.NewRecorder(); handler.ServeHTTP(rec, req); done <- rec }()
			wait, cancel := context.WithTimeout(ctx, 5*time.Second)
			defer cancel()
			for {
				var blocked bool
				if err := lock.QueryRow(wait, "SELECT EXISTS(SELECT FROM pg_locks WHERE NOT granted AND pg_backend_pid()=ANY(pg_blocking_pids(pid)))").Scan(&blocked); err != nil {
					t.Fatal(err)
				}
				if blocked {
					break
				}
				time.Sleep(5 * time.Millisecond)
			}
			want := 403
			switch scenario {
			case "logout":
				exec("UPDATE sessions SET revoked_at=now()")
			case "role":
				exec("UPDATE users SET role='user' WHERE id='owner'")
			case "expired":
				exec("UPDATE sessions SET expires_at=clock_timestamp()")
			case "busy":
				want = 503
				account, err := h.Database.Pool.Begin(wait)
				if err != nil {
					t.Fatal(err)
				}
				defer account.Rollback(ctx)
				if _, err = account.Exec(wait, "SELECT id FROM users WHERE id='owner' FOR UPDATE"); err != nil {
					t.Fatal(err)
				}
			}
			if err := lock.Rollback(ctx); err != nil {
				t.Fatal(err)
			}
			select {
			case rec := <-done:
				var count int
				if err := h.Database.Pool.QueryRow(ctx, "SELECT count(*) FROM audit_events WHERE action='publisher.revoked' AND result='success'").Scan(&count); err != nil {
					t.Fatal(err)
				}
				if rec.Code != want || !h.Database.KeyAllowed(ctx, key) || count != 0 || len(fake.stopped) != 0 {
					t.Fatalf("status=%d audits=%d stops=%v", rec.Code, count, fake.stopped)
				}
			case <-wait.Done():
				t.Fatal("blocked DELETE")
			}
			return
		}
		call("DELETE", path, "", 400)
		call("GET", path+"?unexpected=1", "", 400)
		exec("UPDATE users SET role='user' WHERE id='owner'")
		call("GET", path, "", 403)
		call("DELETE", path, preview.Revision, 403)
		exec("UPDATE users SET role='admin' WHERE id='owner'")
		login()
		call("DELETE", path, preview.Revision, 409)
		preview = call("GET", path, "", 200)
		add("another", key)
		call("DELETE", path, preview.Revision, 409)
		if !h.Database.KeyAllowed(ctx, key) || len(fake.stopped) > 0 {
			t.Fatal("unexpected mutation")
		}
		preview = call("GET", path, "", 200)
		repo.lost = true
		result := call("DELETE", path, preview.Revision, 200)
		if !result.Saved || result.Revision != preview.Revision || len(result.Apps) != 6 || h.Database.KeyAllowed(ctx, key) || !h.Database.KeyAllowed(ctx, other) {
			t.Fatal("persisted outcome")
		}
		for i, want := range []string{"succeeded", "failed", "unknown", "skipped", "skipped", "succeeded"} {
			if result.Apps[i].Stop != want {
				t.Fatalf("%d: %s", i, result.Apps[i].Stop)
			}
		}
		call("DELETE", path, preview.Revision, 409)
		if strings.Join(fake.stopped, ",") != "another,broken,working" {
			t.Fatal(fake.stopped)
		}
		call("DELETE", "/api/v1/publishers/"+other, "", 204)
		if h.Database.KeyAllowed(ctx, other) || len(fake.stopped) != 4 {
			t.Fatal("legacy")
		}
	})
}
