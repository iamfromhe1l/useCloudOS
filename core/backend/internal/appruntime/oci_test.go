package appruntime

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"usecloudos/backend/internal/registry"
	"usecloudos/backend/internal/registrytest"
)

type roundTrip func(*http.Request) (*http.Response, error)

func (f roundTrip) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func TestOCILifecycleAndPolicy(t *testing.T) {
	a := registrytest.Manifest()
	a.Runtime.Type = "container"
	a.Runtime.Image = "example/service:1.0.0"
	a.Backend = nil
	installed := false
	running := false
	creates := 0
	runtime := OCI{Client: &http.Client{Transport: roundTrip(func(r *http.Request) (*http.Response, error) {
		w := httptest.NewRecorder()
		switch {
		case r.URL.Path == "/version":
			_, _ = w.Write([]byte(`{"ApiVersion":"1.56"}`))
		case strings.HasSuffix(r.URL.Path, "/json") && strings.Contains(r.URL.Path, "/containers/"):
			if !installed {
				w.WriteHeader(404)
			} else {
				_ = json.NewEncoder(w).Encode(map[string]any{"Config": map[string]any{"Labels": map[string]string{"io.usecloud.app": "example", "io.usecloud.version": "0.1.0"}}, "State": map[string]any{"Running": running}})
			}
		case strings.Contains(r.URL.Path, "/images/"):
			if r.Method != "GET" {
				t.Error("cached image was pulled")
			}
			_, _ = w.Write([]byte(`{}`))
		case strings.HasSuffix(r.URL.Path, "/containers/create"):
			creates++
			var payload struct {
				HostConfig struct {
					Privileged  bool
					NetworkMode string
					CapDrop     []string
					Binds       []string
					Mounts      []any
				}
			}
			if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
				t.Fatal(err)
			}
			if payload.HostConfig.Privileged || payload.HostConfig.NetworkMode != "none" || len(payload.HostConfig.CapDrop) != 1 || payload.HostConfig.CapDrop[0] != "ALL" || len(payload.HostConfig.Binds) != 0 || len(payload.HostConfig.Mounts) != 0 {
				t.Fatal("unsafe OCI creation defaults")
			}
			installed = true
			w.WriteHeader(201)
		case strings.HasSuffix(r.URL.Path, "/start"):
			running = true
			w.WriteHeader(204)
		case strings.HasSuffix(r.URL.Path, "/stop"):
			running = false
			w.WriteHeader(204)
		case r.Method == "DELETE":
			installed = false
			w.WriteHeader(204)
		default:
			t.Errorf("unexpected OCI request %s %s", r.Method, r.URL.Path)
			w.WriteHeader(500)
		}
		return w.Result(), nil
	})}}
	record := registry.Application{Manifest: a}
	ctx := context.Background()
	if err := runtime.Start(ctx, record); err != nil {
		t.Fatal(err)
	}
	if runtime.Status(ctx, record) != "running" {
		t.Fatal("status")
	}
	if err := runtime.Start(ctx, record); err != nil || creates != 1 {
		t.Fatal("not idempotent")
	}
	if err := runtime.Stop(ctx, record); err != nil {
		t.Fatal(err)
	}
	if err := runtime.Remove(ctx, record); err != nil || installed {
		t.Fatal("not removed")
	}
}

func TestOCIRefusesForeignContainer(t *testing.T) {
	a := registry.Application{Manifest: registrytest.Manifest()}
	runtime := OCI{Client: &http.Client{Transport: roundTrip(func(r *http.Request) (*http.Response, error) {
		w := httptest.NewRecorder()
		if r.Method != http.MethodGet {
			t.Fatalf("foreign container mutated: %s %s", r.Method, r.URL.Path)
		}
		if r.URL.Path == "/version" {
			_, _ = w.Write([]byte(`{"ApiVersion":"1.56"}`))
		} else {
			_, _ = w.Write([]byte(`{"Config":{"Labels":{"io.usecloud.app":"someone-else"}}}`))
		}
		return w.Result(), nil
	})}}
	for _, operation := range []func(context.Context, registry.Application) error{runtime.Start, runtime.Stop, runtime.Remove} {
		if err := operation(context.Background(), a); err == nil {
			t.Fatal("foreign ownership accepted")
		}
	}
}

func TestOCINetworkPolicyCreateRequests(t *testing.T) {
	cases := []struct {
		name        string
		grants      []string
		dataPath    bool
		wantError   bool
		wantNetwork string
		wantMount   bool
	}{
		{name: "no network grants ignores data path", grants: nil, dataPath: true, wantNetwork: "none"},
		{name: "app data alone does not grant network", grants: []string{"storage.app-data"}, dataPath: true, wantNetwork: "none", wantMount: true},
		{name: "lan and internet with app data", grants: []string{"network.lan", "network.internet", "storage.app-data"}, dataPath: true, wantNetwork: "bridge", wantMount: true},
		{name: "lan alone refused", grants: []string{"network.lan"}, wantError: true},
		{name: "internet alone refused", grants: []string{"network.internet"}, wantError: true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			manifest := registrytest.Manifest()
			manifest.Runtime.Type = "container"
			manifest.Runtime.Image = "example/service:1.0.0"
			manifest.Backend = nil
			// Declared permissions are not effective grants.
			manifest.Permissions = []string{"network.lan", "network.internet", "storage.app-data"}
			record := registry.Application{Manifest: manifest, Grants: tc.grants}
			if tc.dataPath {
				record.DataPath = filepath.Join(t.TempDir(), "app-data")
			}
			var requests []string
			runtime := OCI{Client: &http.Client{Transport: roundTrip(func(r *http.Request) (*http.Response, error) {
				if r.URL.Host != "engine" {
					t.Fatalf("unexpected Engine host %q", r.URL.Host)
				}
				request := r.Method + " " + r.URL.Path
				requests = append(requests, request)
				w := httptest.NewRecorder()
				switch request {
				case "GET /version":
					_, _ = w.Write([]byte(`{"ApiVersion":"1.56"}`))
				case "GET /v1.56/images/example/service:1.0.0/json":
					_, _ = w.Write([]byte(`{}`))
				case "GET /v1.56/containers/" + containerName(record) + "/json":
					w.WriteHeader(404)
				case "POST /v1.56/containers/create":
					var payload struct {
						HostConfig struct {
							Privileged  bool
							NetworkMode string
							CapDrop     []string
							SecurityOpt []string
							Binds       []string
							Mounts      []struct {
								Type   string
								Source string
								Target string
							}
						}
					}
					if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
						t.Fatal(err)
					}
					host := payload.HostConfig
					if host.Privileged {
						t.Error("container created privileged")
					}
					if len(host.CapDrop) != 1 || host.CapDrop[0] != "ALL" {
						t.Errorf("CapDrop = %v, want [ALL]", host.CapDrop)
					}
					if len(host.SecurityOpt) != 1 || host.SecurityOpt[0] != "no-new-privileges:true" {
						t.Errorf("SecurityOpt = %v, want no-new-privileges", host.SecurityOpt)
					}
					if len(host.Binds) != 0 {
						t.Errorf("raw binds leaked: %v", host.Binds)
					}
					if host.NetworkMode != tc.wantNetwork {
						t.Errorf("NetworkMode = %q, want %q", host.NetworkMode, tc.wantNetwork)
					}
					if tc.wantMount {
						if len(host.Mounts) != 1 || host.Mounts[0].Type != "bind" || host.Mounts[0].Source != record.DataPath || host.Mounts[0].Target != "/data" {
							t.Errorf("Mounts = %+v, want exactly one bind %s -> /data", host.Mounts, record.DataPath)
						}
					} else if len(host.Mounts) != 0 {
						t.Errorf("unexpected mounts without storage.app-data: %+v", host.Mounts)
					}
					w.WriteHeader(201)
				case "POST /v1.56/containers/" + containerName(record) + "/start":
					w.WriteHeader(204)
				default:
					t.Errorf("unexpected OCI request %s %s", r.Method, r.URL.Path)
					w.WriteHeader(500)
				}
				return w.Result(), nil
			})}}
			err := runtime.Start(context.Background(), record)
			if tc.wantError {
				if err == nil || !strings.Contains(err.Error(), "network policy") {
					t.Fatalf("expected network policy error, got %v", err)
				}
				if len(requests) != 0 {
					t.Fatalf("policy error must precede any Engine request, saw %v", requests)
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			want := []string{"GET /version", "GET /v1.56/containers/" + containerName(record) + "/json",
				"GET /v1.56/images/example/service:1.0.0/json", "POST /v1.56/containers/create",
				"POST /v1.56/containers/" + containerName(record) + "/start"}
			if !slices.Equal(requests, want) {
				t.Fatalf("Engine requests %v; want %v", requests, want)
			}
		})
	}
}
