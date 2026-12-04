package appruntime

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"reflect"
	"strings"
	"testing"

	"usecloudos/backend/internal/registry"
	"usecloudos/backend/internal/registrytest"
)

func TestOCIStartCachedPinnedPlatform(t *testing.T) {
	const version = "/v1.56"
	const host = `{"ApiVersion":"1.56","Os":"linux","Arch":"amd64"}`
	const legacy = `{"ApiVersion":"1.56"}`
	const same = `{"Os":"linux","Architecture":"amd64"}`
	const mismatch = `{"Os":"linux","Architecture":"arm64"}`
	const mismatchMessage = "OCI image platform is incompatible with this engine; choose a matching image"
	pinned := "example/service@sha256:" + strings.Repeat("a", 64)
	const unpinned = "example/service:1.0.0"

	for _, tt := range []struct {
		name, ref, versionReply, imageReply string
		firstImageCode                      int
		steps                               []string
		shouldReject                        bool
	}{
		{"known mismatch", pinned, host, mismatch, 200, []string{"version", "image"}, true},
		{"known cache hit", pinned, host, same, 200, []string{"version", "image", "container", "create", "start"}, false},
		{"definitive miss is reused", pinned, host, "", 404, []string{"version", "image", "container", "pull", "create", "start"}, false},
		{"malformed metadata is still cached", pinned, host, `{"Architecture":4}`, 200, []string{"version", "image", "container", "create", "start"}, false},
		{"version-only engine uses legacy workflow", pinned, legacy, mismatch, 200, []string{"version", "container", "image", "create", "start"}, false},
		{"unexpected inspect status falls back", pinned, host, same, 503, []string{"version", "image", "container", "image", "create", "start"}, false},
		{"unpinned image uses legacy workflow", unpinned, host, mismatch, 200, []string{"version", "container", "image", "create", "start"}, false},
	} {
		t.Run(tt.name, func(t *testing.T) {
			manifest := registrytest.Manifest()
			manifest.Runtime.Type = "container"
			manifest.Runtime.Image = tt.ref
			manifest.Backend = nil
			a := registry.Application{Manifest: manifest}
			var calls []string
			images := 0
			transport := roundTrip(func(req *http.Request) (*http.Response, error) {
				if req.URL.Host != "engine" {
					t.Fatalf("unexpected host: %v", req.URL)
				}
				w := httptest.NewRecorder()
				step := ""
				switch {
				case req.Method == "GET" && req.URL.EscapedPath() == "/version":
					step = "version"
					_, _ = io.WriteString(w, tt.versionReply)
				case req.Method == "GET" && req.URL.EscapedPath() == version+"/images/"+url.PathEscape(tt.ref)+"/json":
					step = "image"
					images++
					if images == 1 {
						w.WriteHeader(tt.firstImageCode)
					}
					_, _ = io.WriteString(w, tt.imageReply)
				case req.Method == "GET" && req.URL.Path == version+"/containers/"+containerName(a)+"/json":
					step = "container"
					w.WriteHeader(404)
				case req.Method == "POST" && req.URL.Path == version+"/images/create":
					if from := req.URL.Query().Get("fromImage"); from != tt.ref {
						t.Fatalf("pulling unexpected reference %q", from)
					}
					step = "pull"
					_, _ = io.WriteString(w, `{"status":"downloaded"}`)
				case req.Method == "POST" && req.URL.Path == version+"/containers/create":
					step = "create"
					w.WriteHeader(201)
				case req.Method == "POST" && req.URL.Path == version+"/containers/"+containerName(a)+"/start":
					step = "start"
					w.WriteHeader(204)
				default:
					t.Fatalf("unexpected request %s %s", req.Method, req.URL)
				}
				calls = append(calls, step)
				return w.Result(), nil
			})
			o := OCI{Client: &http.Client{Transport: transport}}
			err := o.Start(context.Background(), a)
			if tt.shouldReject {
				if err == nil || err.Error() != mismatchMessage {
					t.Fatalf("expected static compatibility error, got %v", err)
				}
			} else if err != nil {
				t.Fatal(err)
			}
			if !reflect.DeepEqual(calls, tt.steps) {
				t.Fatalf("calls=%q, want %q", calls, tt.steps)
			}
			if o.Client.CheckRedirect != nil {
				t.Fatal("original client redirect policy changed")
			}
		})
	}
}
