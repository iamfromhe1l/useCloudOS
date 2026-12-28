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
	"reflect"
	"slices"
	"testing"

	"usecloudos/backend/internal/appmanager"
	"usecloudos/backend/internal/appmanager/groupreview"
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
	id, version, digest string
	plan                g.GroupPlan
	candidate           g.GroupCandidate
	observed            map[string]g.ServiceObservation
	failStart           string
	steps               []string
	calls               int
	// Only the network review fixture has a retained placement and trust owner.
	review  func(g.Intent) *groupreview.Lifecycle
	inspect func() groupreview.Inspection
}

func (f *groupRuntime) matches(a registry.Application) bool {
	return a.Manifest.Metadata.ID == f.id && a.Manifest.Metadata.Version == f.version && a.Digest == f.digest
}

func (f *groupRuntime) Status(ctx context.Context, a registry.Application) string {
	f.calls++
	if !f.matches(a) {
		return "unknown"
	}
	state := f.plan.Observe(f.observed).State
	if f.review != nil {
		state = f.review(g.StartGroup).Status(ctx, f.inspect()).State
	}
	if state == "ready" {
		return "running"
	}
	return state
}

func (f *groupRuntime) Start(ctx context.Context, a registry.Application) error {
	f.calls++
	return f.apply(ctx, a, g.StartGroup)
}
func (f *groupRuntime) Stop(ctx context.Context, a registry.Application) error {
	f.calls++
	return f.apply(ctx, a, g.StopGroup)
}
func (f *groupRuntime) Remove(context.Context, registry.Application) error {
	f.calls++
	return errors.New("fixture cannot remove")
}

func (f *groupRuntime) apply(ctx context.Context, a registry.Application, intent g.Intent) error {
	if !f.matches(a) {
		return errors.New("unbound fixture")
	}
	var next func() g.Step
	if f.review != nil {
		review := f.review(intent)
		next = func() g.Step { return review.Advance(ctx, f.inspect()) }
	} else {
		attempt, err := f.candidate.Begin(intent)
		if err != nil {
			return err
		}
		next = func() g.Step { return attempt.Advance(f.observed) }
	}
	for range len(f.plan.Start) + 1 {
		if err := ctx.Err(); err != nil {
			return err
		}
		step := next()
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
	release := apppackage.ReviewedImmichFixture(t)
	signed, candidate, digest := release.Archive, release.Candidate, release.Digest
	plan, err := candidate.Plan()
	if err != nil {
		t.Fatal(err)
	}
	id := candidate.Metadata.ID
	runtime := &groupRuntime{candidate: candidate, id: id, version: candidate.Metadata.Version, digest: digest, plan: plan, observed: map[string]g.ServiceObservation{}}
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
	control := apppackage.OrdinaryOCIFixture(t)
	if err := os.WriteFile(filepath.Join(catalog, "ordinary.usecloud"), control, 0600); err != nil {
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
	// An empty catalog or a blanket rejection of archives must fail this test.
	var inspected apppackage.Package
	if err := json.Unmarshal(request("POST", "apps/inspect", control, 200), &inspected); err != nil {
		t.Fatal(err)
	}
	controlDigest := fmt.Sprintf("%x", sha256.Sum256(control))
	if inspected.Manifest.Metadata.ID != "ordinary-oci" || inspected.Manifest.Runtime.Type != "container" || inspected.Digest != controlDigest || inspected.Trust != "unsigned" {
		t.Fatalf("unexpected OCI inspection: %+v", inspected)
	}
	entries := list("catalog")
	if len(entries) != 1 || entries[0].Digest != controlDigest || !reflect.DeepEqual(entries[0].Manifest, inspected.Manifest) {
		t.Fatalf("expected only the inspected OCI control: %+v", entries)
	}
	for _, path := range []string{"apps/inspect", "apps/install?confirm=1"} {
		if !bytes.Contains(request("POST", path, signed, 400), []byte("INVALID_PACKAGE")) {
			t.Fatal("unexpected rejection")
		}
	}
	request("POST", "catalog/"+id+"/install?confirm=1&digest="+digest, nil, 404)
	actionPath := "apps/" + id + "/"
	request("POST", actionPath+"start", nil, 404)
	if len(list("apps")) != 0 || runtime.calls != 0 || len(updates) != 0 {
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
	// Target a real fixture row with its current snapshot, so rejection cannot
	// be attributed to a missing target, stale consent or an omitted digest.
	prior := app
	prior.Manifest.Metadata.Version = "0.0.1"
	prior.Digest = fmt.Sprintf("%x", sha256.Sum256([]byte("previous fixture")))
	seed(prior)
	query := "?confirm=1&expectedSnapshot=" + prior.Snapshot()
	for _, tc := range []struct {
		path   string
		body   []byte
		status int
		code   string
	}{
		{"apps/update" + query, signed, 400, "INVALID_PACKAGE"},
		{"catalog/" + id + "/update" + query + "&digest=" + digest, nil, 404, "NOT_FOUND"},
	} {
		reply := request("POST", tc.path, tc.body, tc.status)
		if !bytes.Contains(reply, []byte(tc.code)) {
			t.Fatalf("%s: %s", tc.path, reply)
		}
		rows, err := repo.List(t.Context())
		if err != nil || !reflect.DeepEqual(rows, []registry.Application{prior}) || runtime.calls != 0 || len(updates) != 0 {
			t.Fatalf("%s changed state: rows=%+v err=%v runtime calls=%d events=%d", tc.path, rows, err, runtime.calls, len(updates))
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
	wrongVersion := app
	wrongVersion.Manifest.Metadata.Version = prior.Manifest.Metadata.Version
	wrongDigest := app
	wrongDigest.Digest = prior.Digest
	for _, other := range []registry.Application{wrongVersion, wrongDigest} {
		seed(other)
		request("POST", actionPath+"start", nil, 503)
		if len(runtime.steps) != 0 || len(updates) != 1 || (<-updates).Type != "app.failed" {
			t.Fatal("mismatched distribution triggered a transition")
		}
	}
	seed(app)
	frontend := candidate.Runtime.Group.FrontendService
	// The release test pins the exact service order. Check that HTTP
	// actions follow that contract without another service list.
	var start, stop []string
	for _, id := range plan.Start {
		start = append(start, "start "+id)
	}
	for _, id := range plan.Stop {
		stop = append(stop, "stop "+id)
	}
	runtime.failStart = frontend
	check("start", 503, "app.failed", "failed", "degraded", start...)
	check("stop", 204, "app.stopped", "stopped", "stopped", stop...)
	runtime.failStart = ""
	check("start", 204, "app.started", "running", "running", start...)
	// A fresh read must supersede stale success. Restart must not start any
	// service when its stop phase lacks evidence.
	web := runtime.observed[frontend]
	runtime.observed[frontend] = g.ServiceObservation{}
	if apps := list("apps"); len(apps) != 1 || apps[0].Status != "unknown" {
		t.Fatalf("stale success: %+v", apps)
	}
	check("restart", 503, "app.failed", "failed", "unknown")
	runtime.observed[frontend] = web
	check("restart", 204, "app.started", "running", "running", slices.Concat(stop, start)...)
	check("stop", 204, "app.stopped", "stopped", "stopped", stop...)
}
