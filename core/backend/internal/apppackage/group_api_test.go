package apppackage_test

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"testing"

	"usecloudos/backend/internal/appmanager"
	"usecloudos/backend/internal/apppackage"
	"usecloudos/backend/internal/auth"
	"usecloudos/backend/internal/database"
	"usecloudos/backend/internal/events"
	g "usecloudos/backend/internal/manifest/groupcandidate"
	"usecloudos/backend/internal/platform"
	"usecloudos/backend/internal/registry"
	"usecloudos/backend/internal/registrytest"
)

// A test-only Runtime for the real manager. One pre-provisioned fixture
// owns these observations. No dispatcher, container client or fallback runtime.
type groupRuntime struct {
	id, digest string
	plan       g.GroupPlan
	observed   map[string]g.ServiceObservation
	failStart  string
	steps      []string
}

func (f *groupRuntime) matches(a registry.Application) bool {
	return a.Manifest.Metadata.ID == f.id && a.Digest == f.digest
}

func (f *groupRuntime) Status(_ context.Context, a registry.Application) string {
	if !f.matches(a) {
		return "unknown"
	}
	state := f.plan.Observe(f.observed).State
	if state == "ready" {
		return "running"
	}
	return state
}

func (f *groupRuntime) Start(ctx context.Context, a registry.Application) error {
	return f.apply(ctx, a, g.StartGroup)
}
func (f *groupRuntime) Stop(ctx context.Context, a registry.Application) error {
	return f.apply(ctx, a, g.StopGroup)
}
func (*groupRuntime) Remove(context.Context, registry.Application) error {
	return errors.New("fixture cannot remove")
}

func (f *groupRuntime) apply(ctx context.Context, a registry.Application, intent g.Intent) error {
	if !f.matches(a) {
		return errors.New("unbound fixture")
	}
	for range len(f.plan.Start) + 1 {
		if err := ctx.Err(); err != nil {
			return err
		}
		step := f.plan.Next(intent, f.observed)
		switch step.Action {
		case "done":
			return nil
		case "start":
			health := g.HealthReady
			if step.Service == f.failStart {
				health = g.HealthUnhealthy
			}
			f.observed[step.Service] = g.ServiceObservation{Execution: g.ExecutionRunning, Health: health}
		case "stop":
			f.observed[step.Service] = g.ServiceObservation{Execution: g.ExecutionStopped}
		default:
			return errors.New("fixture transition not confirmed")
		}
		f.steps = append(f.steps, step.Action+" "+step.Service)
	}
	return errors.New("fixture step limit")
}

func TestSignedGroupCoreLifecycle(t *testing.T) {
	raw, err := os.ReadFile("../manifest/groupcandidate/testdata/group-candidate.yaml")
	if err != nil {
		t.Fatal(err)
	}
	signed, _ := apppackage.SignedGroupFixture(t, raw)
	candidate, err := g.ParseGroupCandidate(raw)
	if err != nil {
		t.Fatal(err)
	}
	plan, err := candidate.Plan()
	if err != nil {
		t.Fatal(err)
	}
	id := candidate.Metadata.ID
	digest := fmt.Sprintf("%x", sha256.Sum256(signed))
	runtime := &groupRuntime{id: id, digest: digest, plan: plan, observed: map[string]g.ServiceObservation{}}
	for _, service := range plan.Start {
		runtime.observed[service] = g.ServiceObservation{Execution: g.ExecutionStopped}
	}
	repo := registrytest.New()
	bus := events.New()
	updates, cancel := bus.Subscribe()
	defer cancel()
	catalog := t.TempDir()
	if err := os.WriteFile(filepath.Join(catalog, "fixture.usecloud"), signed, 0600); err != nil {
		t.Fatal(err)
	}
	manager := &appmanager.Manager{Repository: repo, Runtime: runtime, Bus: bus}
	api := platform.HTTP{Manager: manager, Database: &database.Database{}, CatalogRoot: catalog, Auth: auth.Auth{Development: true}}
	handler := api.Bind(http.NotFoundHandler())
	request := func(method, path string, body []byte, want int) []byte {
		t.Helper()
		r := httptest.NewRequest(method, "http://localhost/api/v1/"+path, bytes.NewReader(body))
		r.RemoteAddr = "127.0.0.1:1234"
		r.Header.Set("Origin", "http://localhost")
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		if w.Code != want {
			t.Fatalf("%s %s: got %d, want %d: %s", method, path, w.Code, want, w.Body)
		}
		return w.Body.Bytes()
	}
	list := func(path string) []registry.Application {
		t.Helper()
		var result struct{ Applications []registry.Application }
		if err := json.Unmarshal(request("GET", path, nil, 200), &result); err != nil {
			t.Fatal(err)
		}
		return result.Applications
	}
	for _, path := range []string{"apps/inspect", "apps/install?confirm=1"} {
		if !bytes.Contains(request("POST", path, signed, 400), []byte("INVALID_PACKAGE")) {
			t.Fatal("unexpected rejection")
		}
	}
	request("POST", "catalog/"+id+"/install?confirm=1&digest="+digest, nil, 404)
	actionPath := "apps/" + id + "/"
	request("POST", actionPath+"start", nil, 404)
	if len(list("catalog")) != 0 || len(list("apps")) != 0 || len(runtime.steps) != 0 || len(updates) != 0 {
		t.Fatal("candidate escaped admission boundary")
	}

	// Seed only the test identity and archive digest. No publisher enrollment,
	// package installation, grants, or conversion to an admitted runtime type.
	app := registry.Application{Digest: digest, Status: "stopped", Trust: "unsigned"}
	app.Manifest.Metadata = candidate.Metadata
	seed := func(a registry.Application) {
		t.Helper()
		if err := repo.Save(t.Context(), a); err != nil {
			t.Fatal(err)
		}
	}
	seed(app)
	crossSite := httptest.NewRequest("POST", "http://localhost/api/v1/"+actionPath+"start", nil)
	crossSite.RemoteAddr = "127.0.0.1:1234"
	crossSite.Header.Set("Origin", "https://other.invalid")
	denied := httptest.NewRecorder()
	handler.ServeHTTP(denied, crossSite)
	if denied.Code != 403 || len(updates) != 0 || len(runtime.steps) != 0 {
		t.Fatalf("cross-origin action: %d", denied.Code)
	}
	check := func(action string, code int, event, persisted, live string, steps ...string) {
		t.Helper()
		runtime.steps = nil
		reply := request("POST", actionPath+action, nil, code)
		if code == 503 && !bytes.Contains(reply, []byte("APP_ACTION_FAILED")) {
			t.Fatalf("unexpected failure %s", reply)
		}
		saved, err := repo.Get(t.Context(), id)
		if err != nil || saved.Status != persisted || saved.Digest != digest || saved.UpdatedAt.IsZero() {
			t.Fatalf("registry: %+v %v", saved, err)
		}
		diagnostic := ""
		if code == 503 {
			diagnostic = "Application lifecycle operation failed"
		}
		apps := list("apps")
		if len(apps) != 1 || apps[0].Manifest.Metadata.ID != id || apps[0].Digest != digest || apps[0].UpdateSnapshot != saved.Snapshot() {
			t.Fatalf("wrong registry revision: %+v", apps)
		}
		if apps[0].Status != live || apps[0].LastError != diagnostic || saved.LastError != diagnostic {
			t.Fatalf("%s list: %+v, saved error %q", action, apps, saved.LastError)
		}
		if !slices.Equal(runtime.steps, steps) {
			t.Fatalf("%s: got %v want %v", action, runtime.steps, steps)
		}
		if len(updates) != 1 {
			t.Fatalf("got %d events", len(updates))
		}
		if got := <-updates; got.AppID != id || got.Type != event {
			t.Fatalf("event: %+v", got)
		}
	}
	// Metadata alone cannot authorize this test runtime to act for a different archive.
	other := app
	other.Digest = fmt.Sprintf("%x", sha256.Sum256(raw))
	seed(other)
	request("POST", actionPath+"start", nil, 503)
	if len(runtime.steps) != 0 || len(updates) != 1 || (<-updates).Type != "app.failed" {
		t.Fatal("mismatched archive triggered a transition")
	}
	seed(app)
	runtime.failStart = candidate.Runtime.Group.FrontendService
	check("start", 503, "app.failed", "failed", "degraded", "start database", "start web")
	check("stop", 204, "app.stopped", "stopped", "stopped", "stop web", "stop database")
	runtime.failStart = ""
	check("start", 204, "app.started", "running", "running", "start database", "start web")
	// A fresh read must supersede stale success. Restart must not start any
	// service when its stop phase lacks evidence.
	web := runtime.observed["web"]
	runtime.observed["web"] = g.ServiceObservation{}
	if apps := list("apps"); len(apps) != 1 || apps[0].Status != "unknown" {
		t.Fatalf("stale success: %+v", apps)
	}
	check("restart", 503, "app.failed", "failed", "unknown")
	runtime.observed["web"] = web
	check("restart", 204, "app.started", "running", "running", "stop web", "stop database", "start database", "start web")
	check("stop", 204, "app.stopped", "stopped", "stopped", "stop web", "stop database")
}
