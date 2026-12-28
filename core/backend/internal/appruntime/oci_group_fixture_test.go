package appruntime

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"testing"

	g "usecloudos/backend/internal/manifest/groupcandidate"
)

// This is a test driver, not a Runtime, registry adapter or install entry
// point. Every request uses the injected OCI transport; no sockets or listeners.
type groupFixture struct {
	t            *testing.T
	candidate    g.GroupCandidate
	plan         g.GroupPlan
	root         string
	engine       OCI
	containers   map[string]*fixtureContainer
	mutations    []string
	badImage     string
	unknownImage string
	hold         string
	fail         string
	attempt      *g.Attempt
	intent       g.Intent
}

var (
	fixtureReady          = g.ServiceObservation{Execution: g.ExecutionRunning, Health: g.HealthReady}
	fixtureStarting       = g.ServiceObservation{Execution: g.ExecutionRunning, Health: g.HealthStarting}
	fixtureUnhealthy      = g.ServiceObservation{Execution: g.ExecutionRunning, Health: g.HealthUnhealthy}
	fixtureAbsent         = g.ServiceObservation{Execution: g.ExecutionAbsent}
	fixtureStopped        = g.ServiceObservation{Execution: g.ExecutionStopped}
	fixtureUnknown        = g.ServiceObservation{}
	fixtureRunningUnknown = g.ServiceObservation{Execution: g.ExecutionRunning}
)

type fixtureContainer struct {
	image  string
	labels map[string]string
	state  g.ServiceObservation
	host   map[string]any
	mounts []observedMount
}

func newGroupFixture(t *testing.T) *groupFixture {
	t.Helper()
	raw, err := os.ReadFile("../manifest/groupcandidate/testdata/group-candidate.yaml")
	if err != nil {
		t.Fatal(err)
	}
	c, err := g.ParseGroupCandidate(raw)
	if err != nil {
		t.Fatal(err)
	}
	p, err := c.Plan()
	if err != nil {
		t.Fatal(err)
	}
	f := &groupFixture{t: t, candidate: c, plan: p, root: t.TempDir(), containers: map[string]*fixtureContainer{}}
	for _, id := range p.Start {
		if err := os.Mkdir(filepath.Join(f.root, id), 0700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(f.root, id, "sentinel"), []byte("fixture-"+id), 0600); err != nil {
			t.Fatal(err)
		}
	}
	f.engine = OCI{Client: &http.Client{Transport: roundTrip(f.transport)}}
	return f
}

func (f *groupFixture) service(id string) g.GroupService {
	for _, s := range f.candidate.Runtime.Group.Services {
		if s.ID == id {
			return s
		}
	}
	f.t.Fatalf("unknown fixture service %q", id)
	return g.GroupService{}
}

func (f *groupFixture) name(id string) string {
	// Stable collision-resistant test identity; no production naming policy.
	return fmt.Sprintf("fixture-group-%x", sha256.Sum256([]byte(f.candidate.Metadata.ID+"\x00"+id)))
}

func (f *groupFixture) labels(id string) map[string]string {
	return map[string]string{"io.usecloud.app": f.candidate.Metadata.ID,
		"io.usecloud.service": id, "io.usecloud.version": f.candidate.Metadata.Version}
}

func (f *groupFixture) transport(r *http.Request) (*http.Response, error) {
	f.t.Helper()
	if r.URL.Host != "engine" {
		f.t.Fatal("unexpected Engine destination")
	}
	w := httptest.NewRecorder()
	write := func(v any) {
		if err := json.NewEncoder(w).Encode(v); err != nil {
			f.t.Fatal(err)
		}
	}
	path := r.URL.Path
	switch {
	case r.Method == "GET" && path == "/version":
		write(map[string]string{"ApiVersion": "1.56", "Os": "linux", "Arch": "amd64"})
	case r.Method == "GET" && strings.HasPrefix(path, "/v1.56/images/") && strings.HasSuffix(path, "/json"):
		ref := strings.TrimSuffix(strings.TrimPrefix(path, "/v1.56/images/"), "/json")
		if ref == f.badImage {
			write(map[string]string{"Os": "linux", "Architecture": "arm64"})
		} else if ref == f.unknownImage {
			write(map[string]string{})
		} else {
			found := false
			for _, s := range f.candidate.Runtime.Group.Services {
				if s.Image == ref {
					found = true
				}
			}
			if !found {
				f.t.Fatalf("unexpected image lookup %q", ref)
			}
			write(map[string]string{"Os": "linux", "Architecture": "amd64"})
		}
	case r.Method == "POST" && path == "/v1.56/containers/create":
		name := r.URL.Query().Get("name")
		id := ""
		for _, s := range f.candidate.Runtime.Group.Services {
			if f.name(s.ID) == name {
				id = s.ID
			}
		}
		if id == "" || f.containers[id] != nil {
			f.t.Fatal("unexpected fixture creation")
		}
		var payload struct {
			Image      string
			Labels     map[string]string
			HostConfig struct {
				Privileged           bool
				NetworkMode          string
				RestartPolicy        struct{ Name string }
				CapDrop, SecurityOpt []string
				Mounts               []struct {
					Type, Source, Target string
					BindOptions          struct{ NonRecursive bool }
				}
				PortBindings map[string]any
			}
		}
		if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
			f.t.Fatal(err)
		}
		h := payload.HostConfig
		if payload.Image != f.service(id).Image || !reflect.DeepEqual(payload.Labels, f.labels(id)) ||
			h.RestartPolicy.Name != "no" || h.Privileged || h.NetworkMode != "none" || !slices.Equal(h.CapDrop, []string{"ALL"}) ||
			!slices.Equal(h.SecurityOpt, []string{"no-new-privileges:true"}) || len(h.PortBindings) != 0 ||
			len(h.Mounts) != 1 || !h.Mounts[0].BindOptions.NonRecursive || h.Mounts[0].Type != "bind" || h.Mounts[0].Source != filepath.Join(f.root, id) || h.Mounts[0].Target != "/data" {
			f.t.Fatalf("incorrect fixture creation policy: %s", id)
		}
		f.mutations = append(f.mutations, "create:"+id)
		f.containers[id] = &fixtureContainer{image: payload.Image, labels: payload.Labels, state: fixtureStopped,
			host:   map[string]any{"NetworkMode": h.NetworkMode, "RestartPolicy": h.RestartPolicy, "Mounts": h.Mounts},
			mounts: []observedMount{{"bind", h.Mounts[0].Source, h.Mounts[0].Target, true}}}
		w.WriteHeader(http.StatusCreated)
	default:
		id, action := "", ""
		for _, s := range f.candidate.Runtime.Group.Services {
			prefix := "/v1.56/containers/" + f.name(s.ID)
			if path == prefix || strings.HasPrefix(path, prefix+"/") {
				id = s.ID
				action = strings.TrimPrefix(path, prefix)
			}
		}
		if id == "" {
			f.t.Fatalf("unexpected request %s %s", r.Method, path)
		}
		c := f.containers[id]
		if c == nil {
			w.WriteHeader(http.StatusNotFound)
			break
		}
		switch {
		case r.Method == "GET" && action == "/json":
			state := map[string]any{"Running": false, "Status": "exited"}
			switch c.state {
			case fixtureReady, fixtureStarting:
				health := "healthy"
				if c.state == fixtureStarting {
					health = "starting"
				}
				state = map[string]any{"Running": true, "Status": "running", "Health": map[string]string{"Status": health}}
			case fixtureUnhealthy:
				state = map[string]any{"Running": true, "Status": "running", "Health": map[string]string{"Status": "unhealthy"}}
			case fixtureRunningUnknown:
				state = map[string]any{"Running": true, "Status": "running"}
			case fixtureUnknown:
				state = map[string]any{"Status": "unknown"}
			}
			write(map[string]any{"HostConfig": c.host, "Mounts": c.mounts, "Config": map[string]any{"Image": c.image, "Labels": c.labels}, "State": state})
		case r.Method == "POST" && action == "/start":
			f.mutations = append(f.mutations, "start:"+id)
			if f.fail == "start:"+id {
				c.state = fixtureUnhealthy
				w.WriteHeader(500)
				break
			}
			c.state = fixtureReady
			if f.hold == id {
				c.state = fixtureStarting
			}
			w.WriteHeader(http.StatusNoContent)
		case r.Method == "POST" && action == "/stop":
			if c.state.Execution != g.ExecutionRunning {
				f.t.Fatal("stopped service without confirmed running state")
			}
			f.mutations = append(f.mutations, "stop:"+id)
			c.state = fixtureStopped
			w.WriteHeader(http.StatusNoContent)
		case r.Method == "DELETE" && action == "":
			f.mutations = append(f.mutations, "remove:"+id)
			if c.state != fixtureStopped {
				f.t.Fatal("removed unconfirmed stopped service")
			}
			if f.fail == "remove:"+id {
				w.WriteHeader(500)
				break
			}
			delete(f.containers, id)
			w.WriteHeader(http.StatusNoContent)
		default:
			f.t.Fatalf("unexpected request %s %s", r.Method, path)
		}
	}
	return w.Result(), nil
}

func (f *groupFixture) observations(ctx context.Context, version string) (map[string]g.ServiceObservation, error) {
	out := map[string]g.ServiceObservation{}
	for _, id := range f.plan.Start {
		s, err := f.engine.inspectOwned(ctx, version, f.name(id), f.labels(id), f.service(id).Image)
		if missing(err) {
			out[id] = fixtureAbsent
			continue
		}
		if err != nil {
			return nil, err
		}
		if err := checkRestrictedHost(s, filepath.Join(f.root, id), "/data"); err != nil {
			return nil, err
		}
		out[id] = fixtureUnknown
		if !s.State.Running && (s.State.Status == "exited" || s.State.Status == "created") {
			out[id] = fixtureStopped
		}
		if s.State.Running && s.State.Status == "running" {
			out[id] = fixtureRunningUnknown
			if s.State.Health == nil {
				continue
			}
			switch s.State.Health.Status {
			case "healthy":
				out[id] = fixtureReady
			case "starting":
				out[id] = fixtureStarting
			case "unhealthy":
				out[id] = fixtureUnhealthy
			}
		}
	}
	return out, nil
}

// advance is the test-only binding of the pure transition to existing OCI
// transport and policy primitives. Read all observations, require all cached
// platforms known before any start mutation, and execute at most one step.
func (f *groupFixture) advance(ctx context.Context, intent g.Intent) (_ g.Step, failure error) {
	// A transport failure terminates this operation even if a later read
	// would show the requested effect. Recovery needs a fresh explicit intent.
	defer func() {
		if failure != nil && f.attempt != nil {
			f.attempt.Abort()
		}
	}()
	v, host, err := f.engine.versionAndPlatform(ctx)
	if err != nil {
		return g.Step{}, err
	}
	if intent == g.StartGroup {
		for _, id := range f.plan.Start {
			match, cache, err := f.engine.observeCachedOCIPlatform(ctx, v, f.service(id).Image, host)
			if err != nil || match != ociPlatformCompatible || cache != ociCacheHit {
				return g.Step{}, errors.New("fixture preflight unavailable or incompatible")
			}
		}
	}
	obs, err := f.observations(ctx, v)
	if err != nil {
		return g.Step{}, err
	}
	if f.attempt == nil || f.intent != intent {
		f.attempt, err = f.candidate.Begin(intent)
		if err != nil {
			return g.Step{}, err
		}
		f.intent = intent
	}
	step := f.attempt.Advance(obs)
	if step.Action == "done" {
		f.attempt = nil
	}
	var method, path string
	var body any
	switch step.Action {
	case "create":
		method = "POST"
		path = v + "/containers/create?" + url.Values{"name": {f.name(step.Service)}}.Encode()
		s := f.service(step.Service)
		host := restrictedHostConfig(filepath.Join(f.root, s.ID), "/data")
		body = map[string]any{"Image": s.Image, "Labels": f.labels(s.ID), "HostConfig": host}
	case "start", "stop":
		method = "POST"
		path = v + "/containers/" + f.name(step.Service) + "/" + step.Action
	case "remove":
		method = "DELETE"
		path = v + "/containers/" + f.name(step.Service)
	default:
		return step, nil
	}
	r, err := f.engine.request(ctx, method, path, body)
	if err != nil {
		return step, err
	}
	r.Body.Close()
	return step, nil
}

func (f *groupFixture) finish(intent g.Intent) {
	f.t.Helper()
	for i := 0; i <= 3*len(f.plan.Start); i++ {
		step, err := f.advance(context.Background(), intent)
		if err != nil {
			f.t.Fatal(err)
		}
		if step.Action == "done" {
			return
		}
		if step.Action == "blocked" || step.Action == "wait" {
			f.t.Fatalf("unexpected %v", step)
		}
	}
	f.t.Fatal("fixture transition bound exhausted")
}

func (f *groupFixture) checkData() {
	f.t.Helper()
	for _, id := range f.plan.Start {
		raw, err := os.ReadFile(filepath.Join(f.root, id, "sentinel"))
		if err != nil || string(raw) != "fixture-"+id {
			f.t.Fatalf("fixture data changed: %s", id)
		}
	}
}

func TestGroupFixtureLifecycleThroughOCITransport(t *testing.T) {
	f := newGroupFixture(t)
	ctx := context.Background()
	f.hold = "database"
	for _, action := range []string{"create", "start", "wait"} {
		step, err := f.advance(ctx, g.StartGroup)
		if err != nil || step.Action != action || step.Service != "database" {
			t.Fatalf("%v %v", step, err)
		}
	}
	if f.containers["web"] != nil {
		t.Fatal("dependent started before readiness")
	}
	f.containers["database"].state = fixtureReady
	f.hold = ""
	f.finish(g.StartGroup)
	f.finish(g.StartGroup)
	f.finish(g.StopGroup)
	f.checkData()
	f.finish(g.StartGroup)
	f.checkData()
	f.finish(g.StopGroup)
	f.finish(g.RemoveGroup)
	f.checkData()
	if len(f.containers) != 0 {
		t.Fatal("fixture containers remain")
	}
	f.finish(g.StartGroup)
	f.checkData()
	want := []string{"create:database", "start:database", "create:web", "start:web", "stop:web", "stop:database", "start:database", "start:web", "stop:web", "stop:database", "remove:web", "remove:database", "create:database", "start:database", "create:web", "start:web"}
	if !slices.Equal(f.mutations, want) {
		t.Fatalf("mutations: %v", f.mutations)
	}
}

func TestGroupFixtureFailClosedThroughOCITransport(t *testing.T) {
	t.Run("last image incompatible", func(t *testing.T) {
		f := newGroupFixture(t)
		f.badImage = f.service("web").Image
		if _, err := f.advance(context.Background(), g.StartGroup); err == nil || len(f.mutations) != 0 {
			t.Fatal("mutation before complete preflight")
		}
	})
	t.Run("last image unknown", func(t *testing.T) {
		f := newGroupFixture(t)
		f.unknownImage = f.service("web").Image
		if _, err := f.advance(context.Background(), g.StartGroup); err == nil || len(f.mutations) != 0 {
			t.Fatal("mutation despite unknown preflight")
		}
	})
	t.Run("image mismatch", func(t *testing.T) {
		f := newGroupFixture(t)
		f.finish(g.StartGroup)
		n := len(f.mutations)
		f.containers["web"].image = "example.invalid/fixture/other"
		if _, err := f.advance(context.Background(), g.StopGroup); err == nil || len(f.mutations) != n {
			t.Fatal("image mismatch allowed mutation")
		}
	})
	t.Run("ownership mismatch", func(t *testing.T) {
		f := newGroupFixture(t)
		f.finish(g.StartGroup)
		n := len(f.mutations)
		f.containers["web"].state = fixtureUnhealthy
		f.containers["web"].labels["io.usecloud.service"] = "foreign"
		if _, err := f.advance(context.Background(), g.StopGroup); err == nil || len(f.mutations) != n {
			t.Fatal("foreign mutation")
		}
		f.checkData()
	})
	t.Run("partial failure stop and restart", func(t *testing.T) {
		f := newGroupFixture(t)
		f.fail = "start:web"
		for i := 0; i < 4; i++ {
			_, err := f.advance(context.Background(), g.StartGroup)
			if (i == 3) != (err != nil) {
				t.Fatalf("step %d error %v", i, err)
			}
		}
		obs, err := f.observations(context.Background(), "/v1.56")
		if err != nil || f.plan.Observe(obs).State != "degraded" {
			t.Fatal("partial failure hidden")
		}
		n := len(f.mutations)
		f.finish(g.StopGroup)
		f.checkData()
		f.fail = ""
		f.finish(g.StartGroup)
		f.checkData()
		want := []string{"stop:web", "stop:database", "start:database", "start:web"}
		if !slices.Equal(f.mutations[n:], want) {
			t.Fatalf("wrong recovery order: %v", f.mutations[n:])
		}
		obs, err = f.observations(context.Background(), "/v1.56")
		if err != nil || f.plan.Observe(obs).State != "ready" {
			t.Fatal("fixture restart did not reach ready")
		}
	})
	t.Run("unknown execution or health", func(t *testing.T) {
		f := newGroupFixture(t)
		f.finish(g.StartGroup)
		n := len(f.mutations)
		for _, unknown := range []g.ServiceObservation{fixtureUnknown, fixtureRunningUnknown} {
			f.attempt = nil
			f.containers["web"].state = unknown
			s, err := f.advance(context.Background(), g.StopGroup)
			if err != nil || s.Action != "blocked" || len(f.mutations) != n {
				t.Fatal("unknown state allowed mutation")
			}
		}
		f.checkData()
	})
	t.Run("partial removal", func(t *testing.T) {
		f := newGroupFixture(t)
		f.finish(g.StartGroup)
		f.finish(g.StopGroup)
		f.fail = "remove:database"
		if _, err := f.advance(context.Background(), g.RemoveGroup); err != nil {
			t.Fatal(err)
		}
		if _, err := f.advance(context.Background(), g.RemoveGroup); err == nil || f.containers["database"] == nil {
			t.Fatal("failed removal hidden")
		}
		f.checkData()
		f.fail = ""
		n := len(f.mutations)
		if step, err := f.advance(t.Context(), g.RemoveGroup); err != nil || step.Action != "blocked" || len(f.mutations) != n {
			t.Fatal("unconfirmed removal replayed")
		}
		f.attempt = nil // explicit fresh inspection after operator review
		f.finish(g.RemoveGroup)
		f.checkData()
	})
}

func TestGroupBoundedReadinessAndDrift(t *testing.T) {
	f := newGroupFixture(t)
	f.hold = "database"
	for n := 0; n < 2+g.WaitLimit; n++ {
		step, err := f.advance(t.Context(), g.StartGroup)
		if err != nil || step.Service != "database" || n >= 2 && step.Action != "wait" {
			t.Fatalf("step %d: %v %v", n, step, err)
		}
	}
	for _, state := range []g.ServiceObservation{fixtureStarting, fixtureReady} {
		f.containers["database"].state = state
		if step, err := f.advance(t.Context(), g.StartGroup); err != nil || step.Action != "blocked" || len(f.mutations) != 2 {
			t.Fatal("late readiness unblocked dependent")
		}
	}
	f.finish(g.StopGroup)
	f.checkData()
	for name, change := range map[string]func(*fixtureContainer){
		"network": func(c *fixtureContainer) { c.host["NetworkMode"] = "bridge" },
		"unknown": func(c *fixtureContainer) { delete(c.host, "NetworkMode") },
		"restart": func(c *fixtureContainer) { c.host["RestartPolicy"] = map[string]string{"Name": "always"} },
		"sibling": func(c *fixtureContainer) { c.mounts[0].Source = filepath.Join(f.root, "web") },
		"extra":   func(c *fixtureContainer) { c.mounts = append(c.mounts, c.mounts[0]) },
	} {
		t.Run(name, func(t *testing.T) {
			f := newGroupFixture(t)
			f.finish(g.StartGroup)
			f.finish(g.StopGroup)
			n := len(f.mutations)
			change(f.containers["database"])
			if _, err := f.advance(t.Context(), g.StartGroup); err == nil || len(f.mutations) != n {
				t.Fatal("reused unsafe member")
			}
			f.checkData()
		})
	}
}
