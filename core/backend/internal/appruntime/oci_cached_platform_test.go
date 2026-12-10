package appruntime

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
)

func TestCachedPinnedImagePlatform(t *testing.T) {
	host := ociImagePlatform{OS: "linux", Architecture: "amd64"}
	pinned := "registry.example:5000/org/demo@" + "sha256:" + strings.Repeat("a", 64)
	okBody := `{"Os":"linux","Architecture":"amd64"}`
	for _, tt := range []struct {
		name, ref string
		host      ociImagePlatform
		status    int
		body      string
		want      ociPlatformMatch
		requests  int
		wantError bool
	}{
		{"compatible", pinned, host, 200, okBody, ociPlatformCompatible, 2, false},
		{"incompatible", pinned, host, 200, `{"Os":"linux","Architecture":"arm64"}`, ociPlatformIncompatible, 2, false},
		{"unknown variant", pinned, host, 200, `{"Os":"linux","Architecture":"amd64","Variant":"v1"}`, ociPlatformUnknown, 2, false},
		{"not cached", pinned, host, 404, "", ociPlatformUnknown, 2, false},
		{"Engine failure", pinned, host, 503, "fixture detail", ociPlatformUnknown, 2, true},
		{"no redirects", pinned, host, 302, "", ociPlatformUnknown, 2, true},
		{"bad body", pinned, host, 200, "fixture detail", ociPlatformUnknown, 2, true},
		{"transport failure", pinned, host, 0, "", ociPlatformUnknown, 2, true},
		{"unpinned", "registry.example:5000/org/demo:legacy", host, 0, "", ociPlatformUnknown, 0, false},
		{"host unavailable", pinned, ociImagePlatform{}, 0, "", ociPlatformUnknown, 0, false},
	} {
		t.Run(tt.name, func(t *testing.T) {
			var calls int
			client := &http.Client{Transport: roundTrip(func(req *http.Request) (*http.Response, error) {
				calls++
				if req.Method != http.MethodGet || req.URL.Host != "engine" {
					t.Fatalf("unexpected read-only preflight request: %s %s", req.Method, req.URL)
				}
				w := httptest.NewRecorder()
				switch req.URL.EscapedPath() {
				case "/version":
					_, _ = io.WriteString(w, `{"ApiVersion":"1.56"}`)
				case "/v1.56/images/" + url.PathEscape(pinned) + "/json":
					if tt.status == 0 {
						return nil, errors.New("fixture detail")
					}
					if tt.status == 302 {
						w.Header().Set("Location", "/fixture-redirect")
					}
					w.WriteHeader(tt.status)
					_, _ = io.WriteString(w, tt.body)
				default:
					t.Fatalf("unexpected request path: %q", req.URL.EscapedPath())
				}
				return w.Result(), nil
			})}
			o := OCI{Client: client}
			got, err := o.cachedPinnedImagePlatform(context.Background(), tt.ref, tt.host)
			if got != tt.want || (err != nil) != tt.wantError || calls != tt.requests {
				t.Fatalf("got %q, %v, %d calls; want %q, error=%t, %d calls", got, err, calls, tt.want, tt.wantError, tt.requests)
			}
			if err != nil && (strings.Contains(err.Error(), "fixture detail") || strings.Contains(err.Error(), pinned)) {
				t.Fatal("returned raw Engine detail")
			}
			if client.CheckRedirect != nil {
				t.Fatal("the shared transport policy changed")
			}
		})
	}
}
