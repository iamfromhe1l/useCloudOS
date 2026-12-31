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

type healthFake struct {
	fakeSystemService
	calls  int
	during func()
	extra  []system.BlockDevice
}

func (f *healthFake) HealthInventory(ctx context.Context, name string) (system.Inventory, error) {
	f.calls++
	if name != "sda" {
		return system.Inventory{}, nil
	}
	now := time.Now()
	if f.during != nil {
		f.during()
	}
	return system.Inventory{Devices: append([]system.BlockDevice{{Kind: "disk", Name: "sda", Health: &system.DeviceHealth{Status: "passed", CurrentVerdict: "passed", ObservedAt: &now}}}, f.extra...)}, nil
}
func TestHealthSession(t *testing.T) {
	f := &healthFake{}
	target := "http://localhost/api/v1/storage/devices/health?device=sda"
	request := func(t *testing.T, h http.Handler, cookie *http.Cookie, status int) {
		t.Helper()
		r := httptest.NewRequest("GET", target, nil)
		r.RemoteAddr = "127.0.0.1:1234"
		r.Header.Set("X-Usecloud-Role", "admin")
		if cookie != nil {
			r.AddCookie(cookie)
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if status != 200 && strings.Contains(w.Body.String(), `"devices"`) {
			t.Fatal("inventory disclosed")
		}
		if w.Code != status || strings.Contains(w.Body.String(), "passed") != (status == 200) || status == 200 && w.Header().Get("Cache-Control") != "no-store" {
			t.Fatal(w.Code, w.Body.String())
		}
	}
	a := auth.Auth{Development: true}
	request(t, newTestHandler(f), nil, 403)
	request(t, a.Protect(newTestHandler(f)), nil, 503)
	request(t, a.Protect(New(f, nil, buildinfo.Info{}).WithHealthAuth(a).Handler()), nil, 403)
	if f.calls != 0 {
		t.Fatal("unverified")
	}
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
			schema := fmt.Sprintf("health_%d", time.Now().UnixNano())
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
			h := a.Protect(New(f, nil, buildinfo.Info{}).WithHealthAuth(a).Handler())
			request(t, h, nil, 401)
			request(t, h, cookie, 200)
			testHealthCaptures(t, a, cookie)
			for _, tc := range []struct {
				name   string
				extra  []system.BlockDevice
				status int
			}{
				{"duplicate selected", []system.BlockDevice{{Name: "sda"}}, 503},
				{"duplicate other", []system.BlockDevice{{Name: "sdb"}, {Name: "sdb"}}, 503},
				{"invalid other", []system.BlockDevice{{Name: "../private"}}, 503},
				{"exact limit", inventoryExtras(127), 200},
				{"over limit", inventoryExtras(128), 503},
			} {
				t.Run(tc.name, func(t *testing.T) {
					fake := &healthFake{extra: tc.extra}
					request(t, a.Protect(New(fake, nil, buildinfo.Info{}).WithHealthAuth(a).Handler()), cookie, tc.status)
					if fake.calls != 1 {
						t.Fatal(fake.calls)
					}
				})
			}
			original := target
			for _, suffix := range []string{"&device=sda", "&other=1", "/../sdb", "%zz"} {
				target = original + suffix
				request(t, h, cookie, 400)
			}
			target = original
			target = "http://localhost/api/v1/storage/devices/health?device=missing"
			request(t, h, cookie, 404)
			target = original
			sql := func(query string) { _, err := db.Pool.Exec(ctx, query); must(err) }
			testLocatedActivity(t, a, cookie, sql)
			// Hold the observation while a separate connection revokes its session.
			started := make(chan struct{})
			revoked := make(chan error, 1)
			go func() {
				select {
				case <-started:
				case <-ctx.Done():
					return
				}
				_, err := db.Pool.Exec(ctx, "UPDATE sessions SET revoked_at=now()")
				revoked <- err
			}()
			f.during = func() { close(started); must(<-revoked) }
			request(t, h, cookie, 403)
			cookie = login(nil)
			f.during = func() { sql("UPDATE sessions SET generation=gen_random_uuid()") }
			request(t, h, cookie, 403)
			f.during = func() { sql("UPDATE sessions SET expires_at=now()-interval '1 minute'") }
			request(t, h, cookie, 403)
			cookie = login(nil)
			f.during = func() { sql("UPDATE users SET role='user'") }
			request(t, h, cookie, 403)
			request(t, h, cookie, 403)
			if f.calls != 6 {
				t.Fatal(f.calls)
			}
		})
	}
}

func inventoryExtras(n int) []system.BlockDevice {
	rows := make([]system.BlockDevice, n)
	for i := range rows {
		rows[i] = system.BlockDevice{Name: fmt.Sprintf("disk%d", i), Kind: "disk"}
	}
	return rows
}
