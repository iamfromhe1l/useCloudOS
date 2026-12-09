package appruntime

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestOCIVersionAndPlatform(t *testing.T) {
	const legacy = `{"ApiVersion":"1.56"}`
	want := ociImagePlatform{OS: "linux", Architecture: "amd64"}
	for _, tt := range []struct {
		name, body string
		status     int
		platform   ociImagePlatform
		reject     bool
	}{
		{"complete", `{"ApiVersion":"1.56","Os":"linux","Arch":"amd64","Variant":"v8"}`, 200, want, false},
		{"legacy", legacy, 200, ociImagePlatform{}, false},
		{"malformed optional architecture", `{"ApiVersion":"1.56","Os":"linux","Arch":1}`, 200, ociImagePlatform{}, false},
		{"wrong version", `{"ApiVersion":"2.1"}`, 200, ociImagePlatform{}, true},
		{"trailing json", legacy + "{}", 200, ociImagePlatform{}, true},
		{"at limit", legacy + strings.Repeat(" ", ociEnginePlatformMaxBytes-len(legacy)), 200, ociImagePlatform{}, false},
		{"over limit", legacy + strings.Repeat(" ", ociEnginePlatformMaxBytes-len(legacy)+1), 200, ociImagePlatform{}, true},
		{"wrong status", legacy, 202, ociImagePlatform{}, true},
	} {
		t.Run(tt.name, func(t *testing.T) {
			calls := 0
			o := OCI{Client: &http.Client{Transport: roundTrip(func(req *http.Request) (*http.Response, error) {
				calls++
				if req.Method != http.MethodGet || req.URL.String() != "http://engine/version" {
					t.Fatalf("unexpected request %s %s", req.Method, req.URL)
				}
				w := httptest.NewRecorder()
				w.WriteHeader(tt.status)
				_, _ = io.WriteString(w, tt.body)
				return w.Result(), nil
			})}}
			version, platform, err := o.versionAndPlatform(context.Background())
			if calls != 1 || platform != tt.platform {
				t.Fatalf("calls=%d, platform=%+v", calls, platform)
			}
			if tt.reject {
				if err == nil || version != "" {
					t.Fatalf("unexpected success %q, err=%v", version, err)
				}
			} else if err != nil || version != "/v1.56" {
				t.Fatalf("version=%q, err=%v", version, err)
			}
		})
	}
}
