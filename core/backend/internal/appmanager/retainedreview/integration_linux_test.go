//go:build retainedfixture

package retainedreview

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"usecloudos/backend/internal/appmanager"
	"usecloudos/backend/internal/appruntime"
	"usecloudos/backend/internal/auth"
	"usecloudos/backend/internal/database"
	"usecloudos/backend/internal/events"
	"usecloudos/backend/internal/registry"
)

// In-memory RoundTripper: no daemon, sockets or image acquisition.
type engine struct {
	path    string
	labels  map[string]string
	running bool
	fail    string
	starts  []string
	images  []string
	calls   int
}

func (f *engine) RoundTrip(r *http.Request) (*http.Response, error) {
	f.calls++
	w := httptest.NewRecorder()
	path := strings.TrimPrefix(r.URL.Path, "/v1.45")
	const container = "/containers/usecloud-app-" + id
	switch {
	case r.Method == "GET" && path == "/version":
		w.Write([]byte(`{"ApiVersion":"1.45"}`))
	case r.Method == "GET" && strings.HasPrefix(path, "/images/") && strings.HasSuffix(path, "/json"):
		w.Write([]byte("{}"))
	case r.Method == "GET" && path == container+"/json":
		if f.labels == nil {
			w.WriteHeader(404)
			break
		}
		json.NewEncoder(w).Encode(map[string]any{"Config": map[string]any{"Labels": f.labels}, "State": map[string]bool{"Running": f.running}})
	case r.Method == "POST" && path == "/containers/create":
		var body struct {
			Image      string
			Labels     map[string]string
			HostConfig struct {
				Mounts      []struct{ Source, Target, Type string }
				NetworkMode string
				Privileged  bool
			}
		}
		if json.NewDecoder(r.Body).Decode(&body) != nil || body.Labels["io.usecloud.app"] != id || body.HostConfig.Privileged || body.HostConfig.NetworkMode != "none" || len(body.HostConfig.Mounts) != 1 {
			return nil, errors.New("unexpected container")
		}
		mount := body.HostConfig.Mounts[0]
		if mount.Source != f.path || mount.Target != "/data" || mount.Type != "bind" {
			return nil, errors.New("unexpected mount")
		}
		f.labels = body.Labels
		f.images = append(f.images, body.Image)
		w.WriteHeader(201)
	case r.Method == "POST" && path == container+"/start":
		version := f.labels["io.usecloud.version"]
		if version == f.fail {
			w.WriteHeader(500)
			break
		}
		f.starts = append(f.starts, version)
		f.running = true
	case r.Method == "POST" && path == container+"/stop":
		f.running = false
	case r.Method == "DELETE" && path == container && !f.running:
		f.labels = nil
	default:
		return nil, errors.New("unexpected Engine request")
	}
	return w.Result(), nil
}

func TestSignedReconnect(t *testing.T) {
	t.Run("samePublisher", func(t *testing.T) { rehearse(t, false) })
	t.Run("revokedAfterRemoval", func(t *testing.T) { rehearse(t, true) })
}

func rehearse(t *testing.T, revoke bool) {
	ctx := t.Context()
	socket := os.Getenv("RETAINED_FIXTURE_SOCKET")
	if filepath.Dir(socket) != "/dev/shm" || !strings.HasPrefix(filepath.Base(socket), "review.") || strings.ContainsAny(socket, "?&#%+,") {
		t.Fatal("requires isolated fixture socket")
	}
	openDB := func() *database.Database {
		db, e := database.Open(ctx, "postgres://fixture@localhost/postgres?host="+socket+"&sslmode=disable")
		must(t, e)
		return db
	}
	db := openDB()
	defer func() { db.Pool.Close() }()
	login := auth.Auth{Pool: db.Pool, SecureCookie: true}
	must(t, login.Bootstrap(ctx, "synthetic-only-credential"))
	w := httptest.NewRecorder()
	login.Login(w, httptest.NewRequest("POST", "https://fixture.invalid/login", strings.NewReader(`{"username":"owner","password":"synthetic-only-credential"}`)))
	cookies := w.Result().Cookies()
	if len(cookies) != 1 {
		t.Fatal("login failed")
	}
	admin := func(fn func(context.Context)) {
		a := auth.Auth{Pool: db.Pool}
		req := httptest.NewRequest("GET", "https://fixture.invalid/review", nil)
		req.AddCookie(cookies[0])
		called := false
		a.Protect(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
			before, ok := a.CurrentAdminSession(r.Context())
			if !ok {
				t.Fatal("admin required")
			}
			fn(r.Context())
			after, ok := a.CurrentAdminSession(r.Context())
			if !ok || before != after {
				t.Fatal("session changed")
			}
			called = true
		})).ServeHTTP(httptest.NewRecorder(), req)
		if !called {
			t.Fatal("not authenticated")
		}
	}
	_, key, e := ed25519.GenerateKey(rand.Reader)
	must(t, e)
	_, other, e := ed25519.GenerateKey(rand.Reader)
	must(t, e)
	a, b := signed(t, key, "1.0.0", "1"), signed(t, key, "1.1.0", "2")
	foreign := signed(t, other, "1.1.0", "2")
	root := t.TempDir()
	data := t.TempDir()
	engine := &engine{path: filepath.Join(data, id)}
	manager := func() *appmanager.Manager {
		return &appmanager.Manager{Root: root, DataRoot: data, Bus: events.New(), Repository: db, ResolveTrust: db.ResolveTrust, KeyAllowed: db.KeyAllowed, Runtime: appruntime.OCI{Client: &http.Client{Transport: engine}}}
	}
	var review *Review
	var revision string
	sentinel := filepath.Join(engine.path, "marker")
	unchanged := func() {
		bytes, e := os.ReadFile(sentinel)
		must(t, e)
		if string(bytes) != "fixture-only" {
			t.Fatal("retained bytes changed")
		}
	}
	admin(func(ctx context.Context) {
		for _, v := range []release{a, foreign} {
			s := v.pkg(t).Signature
			must(t, db.TrustPublisher(ctx, database.Publisher{KeyID: s.KeyID, PublisherID: s.PublisherID, PublicKey: s.PublicKey, Name: s.PublisherName}))
		}
		review, e = Begin(ctx, db, data, a.raw, a.pin)
		must(t, e)
		m := manager()
		initial, e := m.Install(ctx, a.pkg(t), true)
		must(t, e)
		must(t, review.Observe(ctx, db, a.raw, a.pin, initial.Snapshot(), false))
		must(t, os.WriteFile(sentinel, []byte("fixture-only"), 0600))
		must(t, m.Action(ctx, id, "stop"))
		must(t, m.Action(ctx, id, "start"))
		unchanged()
		row, e := db.Get(ctx, id)
		must(t, e)
		calls := engine.calls
		if !errors.Is(m.Update(ctx, b.pkg(t), true, "stale"), appmanager.ErrUpdateSnapshotChanged) || m.Update(ctx, foreign.pkg(t), true, row.Snapshot()) == nil || engine.calls != calls {
			t.Fatal("invalid update reached runtime")
		}
		engine.fail = b.pin.Version
		if !errors.Is(m.Update(ctx, b.pkg(t), true, row.Snapshot()), appmanager.ErrUpdateRolledBack) {
			t.Fatal("rollback not confirmed")
		}
		unchanged()
		row, e = db.Get(ctx, id)
		must(t, e)
		must(t, review.Observe(ctx, db, a.raw, a.pin, row.Snapshot(), false))
		engine.fail = ""
		must(t, m.Update(ctx, b.pkg(t), true, row.Snapshot()))
		row, e = db.Get(ctx, id)
		must(t, e)
		revision = row.Snapshot()
		must(t, review.Observe(ctx, db, b.raw, b.pin, revision, true))
		unchanged()
		must(t, m.Uninstall(ctx, id, false))
		unchanged()
	})
	defer review.Close()
	db.Pool.Close()
	db = openDB()
	admin(func(ctx context.Context) {
		calls := engine.calls
		if _, e := db.Get(ctx, id); !errors.Is(e, registry.ErrNotFound) {
			t.Fatal("unexpected registration")
		}
		_, e := Begin(ctx, db, data, b.raw, b.pin)
		refuse(t, e)
		p := foreign.pkg(t)
		must(t, db.ResolveTrust(ctx, p))
		if p.Trust != "verified" {
			t.Fatal("expected second trusted publisher")
		}
		refuse(t, review.CheckRetained(ctx, db, foreign.raw, foreign.pin, revision))
		refuse(t, review.CheckRetained(ctx, db, b.raw, b.pin, "stale"))
		refuse(t, review.CheckRetained(ctx, db, b.raw[:len(b.raw)/2], b.pin, revision))
		refuse(t, review.CheckRetained(ctx, db, a.raw, a.pin, revision))
		if engine.calls != calls {
			t.Fatal("negative review touched runtime")
		}
		must(t, review.CheckRetained(ctx, db, b.raw, b.pin, revision))
		m := manager()
		if revoke {
			result, e := db.Pool.Exec(ctx, "UPDATE publisher_keys SET revoked_at=now() WHERE key_id=$1 AND revoked_at IS NULL", b.pin.Key)
			must(t, e)
			if result.RowsAffected() != 1 {
				t.Fatal("missing fixture key")
			}
			refuse(t, review.CheckRetained(ctx, db, b.raw, b.pin, revision))
			if _, e := m.Install(ctx, b.pkg(t), true); e == nil || engine.calls != calls {
				t.Fatal("revoked install reached engine")
			}
			unchanged()
			return
		}
		next, e := m.Install(ctx, b.pkg(t), true)
		must(t, e)
		must(t, review.Observe(ctx, db, b.raw, b.pin, next.Snapshot(), false))
		unchanged()
		if !slices.Equal(engine.images, []string{a.pin.Image, b.pin.Image, a.pin.Image, b.pin.Image, b.pin.Image}) || !slices.Equal(engine.starts, []string{"1.0.0", "1.0.0", "1.0.0", "1.1.0", "1.1.0"}) {
			t.Fatalf("unexpected fixture sequence: %v %v", engine.images, engine.starts)
		}
		must(t, m.Uninstall(ctx, id, false))
		unchanged()
	})
}
