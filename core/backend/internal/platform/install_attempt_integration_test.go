package platform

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
	"usecloudos/backend/internal/appmanager"
	"usecloudos/backend/internal/auth"
	"usecloudos/backend/internal/database"
	"usecloudos/backend/internal/registry"
	"usecloudos/backend/internal/registrytest"
)

// Exercise the protected router against a disposable schema, without unpacking
// a package or starting a runtime. Simulate the initial registry transaction.
func TestInstallReceiptHTTP(t *testing.T) {
	connection := os.Getenv("USECLOUD_TEST_DATABASE_URL")
	if connection == "" {
		t.Skip("requires disposable PostgreSQL")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, connection)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	schema := fmt.Sprintf("install_receipt_%d", time.Now().UnixNano())
	if _, err = pool.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		t.Fatal(err)
	}
	defer func() {
		if _, err := pool.Exec(ctx, "DROP SCHEMA "+schema+" CASCADE"); err != nil {
			t.Error(err)
		}
	}()
	u, err := url.Parse(connection)
	if err != nil {
		t.Fatal(err)
	}
	q := u.Query()
	q.Set("search_path", schema)
	u.RawQuery = q.Encode()
	db, err := database.Open(ctx, u.String())
	if err != nil {
		t.Fatal(err)
	}
	defer db.Pool.Close()
	authn := auth.Auth{Pool: db.Pool}
	const password = "synthetic-test-only"
	if err = authn.Bootstrap(ctx, password); err != nil {
		t.Fatal(err)
	}
	handler := HTTP{Manager: &appmanager.Manager{Repository: db}, Database: db, Auth: authn}.Bind(http.NotFoundHandler())
	login := httptest.NewRecorder()
	handler.ServeHTTP(login, httptest.NewRequest("POST", "http://localhost/api/v1/login", strings.NewReader(`{"username":"owner","password":"`+password+`"}`)))
	if len(login.Result().Cookies()) != 1 {
		t.Fatalf("login: %d", login.Code)
	}
	var subject string
	if err = db.Pool.QueryRow(ctx, "SELECT family_subject::text FROM users WHERE id='owner'").Scan(&subject); err != nil {
		t.Fatal(err)
	}
	a := database.InstallAttempt{Actor: "owner", Subject: subject, AppID: "example", Attempt: "12345678-1234-4abc-8abc-123456789abc", Digest: strings.Repeat("a", 64)}
	reserved, err := db.ReserveInstall(ctx, a)
	if err != nil {
		t.Fatal(err)
	}
	check := func(want int, body string) {
		t.Helper()
		r := httptest.NewRequest("GET", "http://localhost/api/v1/apps/example/install-attempt/"+a.Attempt+"?digest="+a.Digest, nil)
		r.AddCookie(login.Result().Cookies()[0])
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		if w.Code != want || w.Header().Get("Cache-Control") != "no-store" || body != "" && strings.TrimSpace(w.Body.String()) != body {
			t.Fatalf("unexpected receipt response, status %d", w.Code)
		}
	}
	check(200, `{"result":"unknown"}`)
	if err = db.Save(reserved, registry.Application{Manifest: registrytest.Manifest(), Status: "installed", Digest: a.Digest, Trust: "unsigned", InstalledAt: time.Now(), UpdatedAt: time.Now()}); err != nil {
		t.Fatal(err)
	}
	check(200, `{"result":"registered"}`)
	a.Digest = strings.Repeat("b", 64)
	check(200, `{"result":"unknown"}`)
	a.Digest = "invalid"
	check(400, "")
	a.Digest = strings.Repeat("a", 64)
	if _, err = db.Pool.Exec(ctx, "UPDATE users SET role='user' WHERE id='owner'"); err != nil {
		t.Fatal(err)
	}
	check(403, "")
}
