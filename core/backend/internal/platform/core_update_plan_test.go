package platform

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"usecloudos/backend/internal/api"
	"usecloudos/backend/internal/appmanager"
	"usecloudos/backend/internal/auth"
	"usecloudos/backend/internal/buildinfo"
	"usecloudos/backend/internal/database"
	"usecloudos/backend/internal/system"
)

const corePlanPath = "/api/v1/system/core-update-plan"

func TestCoreUpdatePlanAuthenticatedHTTP(t *testing.T) {
	connection := os.Getenv("USECLOUD_TEST_DATABASE_URL")
	if connection == "" {
		t.Skip("set USECLOUD_TEST_DATABASE_URL to a disposable PostgreSQL instance")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, connection)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	schema := fmt.Sprintf("usecloud_plan_test_%d", time.Now().UnixNano())
	identifier := pgx.Identifier{schema}.Sanitize()
	if _, err = pool.Exec(ctx, "CREATE SCHEMA "+identifier); err != nil {
		t.Fatal(err)
	}
	defer func() {
		cleanup, done := context.WithTimeout(context.Background(), 5*time.Second)
		defer done()
		if _, err = pool.Exec(cleanup, "DROP SCHEMA "+identifier+" CASCADE"); err != nil {
			t.Error(err)
		}
	}()
	parsed, err := url.Parse(connection)
	if err != nil {
		t.Fatal(err)
	}
	query := parsed.Query()
	query.Set("search_path", schema)
	parsed.RawQuery = query.Encode()
	db, err := database.Open(ctx, parsed.String())
	if err != nil {
		t.Fatal(err)
	}
	defer db.Pool.Close()

	// Only synthetic users in the new schema. Use the real Login and Protect middleware.
	const password = "fixture-only-test-password"
	hash, err := auth.HashPassword(password)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = db.Pool.Exec(ctx, `INSERT INTO users(id,username,password_hash,role)
 VALUES ('owner','owner',$1,'admin'),('guest','guest',$1,'user')`, hash); err != nil {
		t.Fatal(err)
	}
	running := buildinfo.Info{Version: "0.4.0", Commit: "299a433e11d5", BuildTime: "unknown"}
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	h := HTTP{Manager: &appmanager.Manager{}, Database: db, Auth: auth.Auth{Pool: db.Pool}}
	server := httptest.NewServer(h.Bind(api.New(nil, logger, running).Handler()))
	defer server.Close()
	client := server.Client()
	get := func(c *http.Client, path string, want int) *http.Response {
		t.Helper()
		res, err := c.Get(server.URL + path)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { res.Body.Close() })
		if res.StatusCode != want {
			t.Fatalf("GET %s: status %d, want %d", path, res.StatusCode, want)
		}
		return res
	}
	get(client, corePlanPath, http.StatusUnauthorized)
	version := get(client, "/api/v1/version", http.StatusOK)
	var info buildinfo.Info
	if err = json.NewDecoder(version.Body).Decode(&info); err != nil || info != running {
		t.Fatal("public version contract changed")
	}
	login := func(user string) *http.Client {
		t.Helper()
		jar, err := cookiejar.New(nil)
		if err != nil {
			t.Fatal(err)
		}
		c := &http.Client{Jar: jar, Timeout: 5 * time.Second}
		body, err := json.Marshal(map[string]string{"username": user, "password": password})
		if err != nil {
			t.Fatal(err)
		}
		res, err := c.Post(server.URL+"/api/v1/login", "application/json", bytes.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		if res.StatusCode != http.StatusOK {
			t.Fatalf("fixture sign-in failed: %d", res.StatusCode)
		}
		return c
	}
	ordinary := login("guest")
	get(ordinary, corePlanPath, http.StatusForbidden)
	owner := login("owner")
	res := get(owner, corePlanPath+"?target=fixture&trusted=true", http.StatusOK)
	defer res.Body.Close()
	if res.Header.Get("Cache-Control") != "no-store" {
		t.Fatal("administrator plan must not be cached")
	}
	var plan system.CoreUpdatePlan
	if err = json.NewDecoder(res.Body).Decode(&plan); err != nil {
		t.Fatal(err)
	}
	if plan.Running != running || plan.Target != nil || plan.Status != "unavailable" || plan.Blocker.Code != "TRUSTED_CORE_CHANNEL_UNAVAILABLE" {
		t.Fatal("incorrect plan or client input influenced target")
	}
	if plan.Applicability != "unknown" || plan.Compatibility != "unknown" || !plan.Restart.RequiredAfterInstall || plan.Restart.Pending != "unknown" {
		t.Fatal("unsupported update claim")
	}
	for _, method := range []string{http.MethodPost, http.MethodPut, http.MethodDelete} {
		req, err := http.NewRequest(method, server.URL+corePlanPath, strings.NewReader("{}"))
		if err != nil {
			t.Fatal(err)
		}
		res, err := owner.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		if res.StatusCode != http.StatusMethodNotAllowed || res.Header.Get("Allow") != "GET" {
			t.Fatalf("%s accepted: %d", method, res.StatusCode)
		}
	}
}
