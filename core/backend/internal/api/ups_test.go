package api

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"usecloudos/backend/internal/auth"
	"usecloudos/backend/internal/buildinfo"
	"usecloudos/backend/internal/database"
	"usecloudos/backend/internal/system"
)

func TestUPSAccess(t *testing.T) {
	const target = "http://localhost/api/v1/system/ups"
	reader := new(system.UPSReader)
	request := func(h http.Handler, c *http.Cookie, method, suffix, body string, status int, want string) {
		t.Helper()
		r := httptest.NewRequest(method, target+suffix, strings.NewReader(body))
		r.RemoteAddr = "127.0.0.1:1234"
		r.Header.Set("X-Usecloud-Role", "admin")
		if c != nil {
			r.AddCookie(c)
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		data := strings.TrimSpace(w.Body.String())
		if w.Code != status || !strings.Contains(data, want) || status != 401 && w.Header().Get("Cache-Control") != "no-store" || want != "observed" && strings.Contains(data, "flags") {
			t.Fatal(w.Code, data)
		}
	}
	handler := func(a auth.Auth, r *system.UPSReader) http.Handler {
		return a.Protect(New(nil, nil, buildinfo.Info{}).WithHealthAuth(a).WithUPS(r).Handler())
	}
	request(handler(auth.Auth{Development: true}, reader), nil, "GET", "", "", 403, "")
	if dsn := os.Getenv("USECLOUD_TEST_DATABASE_URL"); dsn != "" {
		t.Run("protected", func(t *testing.T) {
			ctx := t.Context()
			must := func(err error) {
				t.Helper()
				if err != nil {
					t.Fatal(err)
				}
			}
			pool, err := pgxpool.New(ctx, dsn)
			must(err)
			defer pool.Close()
			schema := fmt.Sprintf("ups_%d", time.Now().UnixNano())
			_, err = pool.Exec(ctx, "CREATE SCHEMA "+schema)
			must(err)
			defer func() { _, err := pool.Exec(ctx, "DROP SCHEMA "+schema+" CASCADE"); must(err) }()
			u, err := url.Parse(dsn)
			must(err)
			query := u.Query()
			query.Set("search_path", schema)
			u.RawQuery = query.Encode()
			db, err := database.Open(ctx, u.String())
			must(err)
			defer db.Pool.Close()
			a := auth.Auth{Pool: db.Pool, Origin: "http://localhost"}
			must(a.Bootstrap(ctx, "synthetic-only"))
			login := func(old *http.Cookie) *http.Cookie {
				r := httptest.NewRequest("POST", "http://localhost/", strings.NewReader(`{"username":"owner","password":"synthetic-only"}`))
				if old != nil {
					r.AddCookie(old)
				}
				w := httptest.NewRecorder()
				a.Login(w, r)
				if w.Code != 200 {
					t.Fatal("login", w.Code)
				}
				return w.Result().Cookies()[0]
			}
			cookie := login(nil)

			h := handler(a, reader)
			request(h, nil, "GET", "", "", 401, "")
			request(handler(a, nil), cookie, "GET", "", "", 200, `{"status":"unavailable"}`)
			generation := new(system.UPSGeneration)
			read := func(ctx context.Context) (system.UPSSample, error) {
				return system.UPSSample{Generation: generation, Status: "observed", Flags: []string{"OB", "LB"}, ObservedAt: time.Now()}, nil
			}
			reader.Bind(generation, read)
			request(h, cookie, "POST", "", "", 405, "")
			request(h, cookie, "GET", "?host=private", "", 400, "")
			request(h, cookie, "GET", "", "path", 400, "")
			request(h, cookie, "GET", "", "", 200, "observed")
			slow := new(system.UPSReader)
			slow.Bind(generation, func(ctx context.Context) (system.UPSSample, error) { <-ctx.Done(); return read(ctx) })
			request(handler(a, slow), cookie, "GET", "", "", 200, `{"status":"timeout"}`)
			for _, stmt := range []string{"UPDATE sessions SET generation=gen_random_uuid()", "UPDATE sessions SET revoked_at=now()", "UPDATE sessions SET expires_at=now()-interval '1 minute'", "UPDATE users SET role='user'"} {
				if strings.Contains(stmt, "expires_at") || strings.Contains(stmt, "role=") {
					cookie = login(nil)
				}
				changed := make(chan error, 1)
				reader.Bind(generation, func(ctx context.Context) (system.UPSSample, error) {
					_, err := db.Pool.Exec(ctx, stmt)
					changed <- err
					return read(ctx)
				})
				request(h, cookie, "GET", "", "", 403, "")
				select {
				case err := <-changed:
					must(err)
				default:
					t.Fatal("source never entered")
				}
			}
			reader.Bind(generation, func(context.Context) (system.UPSSample, error) {
				t.Error("ordinary user read")
				return system.UPSSample{}, nil
			})
			request(h, cookie, "GET", "", "", 403, "")
		})
	}
}
