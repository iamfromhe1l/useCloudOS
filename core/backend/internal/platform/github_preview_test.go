package platform

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"usecloudos/backend/internal/appmanager"
	"usecloudos/backend/internal/auth"
)

type githubFixture func(*http.Request) (*http.Response, error)

func (f githubFixture) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

const githubOK = `{"full_name":"Demo/Repo","private":false,"visibility":"public","disabled":false,"archived":false,"fork":true,"default_branch":"main","description":"never forward","clone_url":"https://example.org"}`

func TestGithubPreview(t *testing.T) {
	for _, tc := range []struct {
		name   string
		status int
		body   string
		want   int
	}{
		{"public", 200, githubOK, 200},
		{"missing", 404, "", 404},
		{"rate", 403, "", 429},
		{"denied", 403, "", 503},
		{"limited", 429, "", 429},
		{"outage", 502, "", 503},
		{"offline", 0, "", 503},
		{"redirect", 301, "", 422},
		{"restricted", 451, "", 422},
		{"private", 200, strings.Replace(githubOK, "false", "true", 1), 422},
		{"internal", 200, strings.Replace(githubOK, "public", "internal", 1), 422},
		{"renamed", 200, strings.Replace(githubOK, "Demo", "Different", 1), 422},
		{"missing flags", 200, "{}", 422},
		{"disabled", 200, strings.Replace(githubOK, `"disabled":false`, `"disabled":true`, 1), 422},
		{"large", 200, githubOK + strings.Repeat(" ", maxGithubBytes), 422},
		{"unsafe", 200, strings.Replace(githubOK, "main", "bad\u202e", 1), 422},
		{"html", 200, githubOK, 422},
		{"broken", 200, githubOK + "{}", 422},
	} {
		t.Run(tc.name, func(t *testing.T) {
			calls := 0
			fixture := githubFixture(func(req *http.Request) (*http.Response, error) {
				calls++
				if req.Method != "GET" || req.URL.String() != githubOrigin+"demo/repo" || req.Body != nil || len(req.Header) != 2 || req.Header.Get("User-Agent") != "useCloudOS-Store" || req.Header.Get("Accept") != "application/vnd.github+json" {
					t.Fatal("unexpected upstream request")
				}
				if _, ok := req.Context().Deadline(); !ok {
					t.Fatal("missing deadline")
				}
				if tc.status == 0 {
					return nil, errors.New("private diagnostic")
				}
				h := http.Header{"Content-Type": {"application/json"}}
				if tc.name == "rate" {
					h.Set("X-RateLimit-Remaining", "0")
				}
				if tc.name == "html" {
					h.Set("Content-Type", "text/html")
				}
				if tc.status == 301 {
					h.Set("Location", "https://example.org/")
				}
				return &http.Response{StatusCode: tc.status, Body: io.NopCloser(strings.NewReader(tc.body)), Header: h}, nil
			})
			w := githubRequest(fixture, `"demo/repo"`, "http://localhost", true)
			if calls != 1 || w.Code != tc.want || w.Header().Get("Cache-Control") != "no-store" || strings.Contains(w.Body.String(), "example.org") || strings.Contains(w.Body.String(), "diagnostic") {
				t.Fatalf("calls %d: %d %s", calls, w.Code, w.Body)
			}
			if tc.want == 200 && strings.TrimSpace(w.Body.String()) != `{"full_name":"Demo/Repo","default_branch":"main","archived":false,"fork":true}` {
				t.Fatal(w.Body)
			}
		})
	}
}

func githubRequest(rt http.RoundTripper, body, origin string, dev bool) *httptest.ResponseRecorder {
	h := HTTP{Manager: &appmanager.Manager{}, Auth: auth.Auth{Development: dev}}
	return serveGithub(context.Background(), h.bind(http.NotFoundHandler(), rt), body, origin)
}

func serveGithub(ctx context.Context, handler http.Handler, body, origin string) *httptest.ResponseRecorder {
	r := httptest.NewRequestWithContext(ctx, "POST", "http://localhost/api/v1/catalog/github/preview", strings.NewReader(body))
	r.RemoteAddr = "127.0.0.1:1234"
	r.Header.Set("Origin", origin)
	r.Header.Set("Content-Type", "application/json")
	r.Header.Set("Authorization", "test-only")
	r.Header.Set("Cookie", "fixture=unused")
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, r)
	return w
}

func TestGithubBoundary(t *testing.T) {
	rt := githubFixture(func(*http.Request) (*http.Response, error) { t.Fatal("unexpected outbound call"); return nil, nil })
	w := httptest.NewRecorder()
	githubPreview(rt).ServeHTTP(w, httptest.NewRequest("POST", "http://localhost/", nil))
	if w.Code != 403 || !strings.Contains(w.Body.String(), "PERMISSION_DENIED") {
		t.Fatal("missing administrator check")
	}
	if githubRequest(rt, `"a/b"`, "", true).Code != 422 {
		t.Fatal("missing origin accepted")
	}
	for _, s := range []string{"https://github.com/demo/repo", "a/..", "a/.", "a/b.git", "a/b/extra", "a/b?x", "a/b#x", "a/@x", "x--y/z", "a/%2e", "a/" + strings.Repeat("b", 200)} {
		if w := githubRequest(rt, `"`+s+`"`, "http://localhost", true); w.Code != 422 {
			t.Fatal(w.Code)
		}
	}
	if githubRequest(rt, `"a/b"`, "http://localhost", false).Code != 401 || githubRequest(rt, `"a/b"`, "http://example.org", true).Code != 403 {
		t.Fatal("auth boundary")
	}
	for _, ip := range []string{"127.0.0.1", "169.254.169.254", "10.0.0.1", "172.16.0.1", "192.168.1.10", "100.64.0.1", "::1", "0.1.2.3", "198.18.0.1", "224.0.0.1"} {
		if githubPublicIP(netip.MustParseAddr(ip)) {
			t.Fatal(ip)
		}
	}
	if !githubPublicIP(netip.MustParseAddr("140.82.112.5")) || githubTransport().Proxy != nil {
		t.Fatal("transport policy")
	}
}

func TestGithubRejectsAmbiguousFields(t *testing.T) {
	for _, field := range []string{
		`"private":true`, `"pr\u0069vate":true`, `"PRIVATE":true`,
		`"full_name":"other/repo"`, `"visibility":"internal"`, `"disabled":true`,
		`"archived":false`, `"fork":null`, `"default_branch":"other"`,
	} {
		t.Run(field, func(t *testing.T) {
			body := "{" + field + "," + githubOK[1:]
			fixture := githubFixture(func(*http.Request) (*http.Response, error) {
				return &http.Response{StatusCode: 200, Header: http.Header{"Content-Type": {"application/json"}}, Body: io.NopCloser(strings.NewReader(body))}, nil
			})
			w := githubRequest(fixture, `"demo/repo"`, "http://localhost", true)
			if w.Code != 422 || !strings.Contains(w.Body.String(), "GITHUB_UNSUPPORTED") {
				t.Fatalf("accepted ambiguous field: %d", w.Code)
			}
		})
	}
	nested := `{"parent":{"private":true,"full_name":"other/name"},` + githubOK[1:]
	if _, ok := publicMetadata(strings.NewReader(nested), "demo/repo"); !ok {
		t.Fatal("nested fields are independent")
	}
}

func TestGithubConcurrentChecks(t *testing.T) {
	for _, release := range []string{"cancel", "error"} {
		t.Run(release, func(t *testing.T) {
			ctx, cancel := context.WithTimeout(t.Context(), 4*time.Second)
			defer cancel()
			first, stop := context.WithCancel(ctx)
			defer stop()
			entered := make(chan struct{}, 2)
			fail := make(chan struct{})
			var calls atomic.Int32
			rt := githubFixture(func(r *http.Request) (*http.Response, error) {
				switch calls.Add(1) {
				case 1:
					entered <- struct{}{}
					select {
					case <-fail:
						return nil, errors.New("fixture failure")
					case <-r.Context().Done():
						return nil, r.Context().Err()
					}
				case 2:
					entered <- struct{}{}
					<-r.Context().Done()
					return nil, r.Context().Err()
				}
				return &http.Response{StatusCode: 200, Header: http.Header{"Content-Type": {"application/json"}}, Body: io.NopCloser(strings.NewReader(githubOK))}, nil
			})
			h := HTTP{Manager: &appmanager.Manager{}, Auth: auth.Auth{Development: true}}
			handler := h.bind(http.NotFoundHandler(), rt)
			request := func(c context.Context) *httptest.ResponseRecorder {
				return serveGithub(c, handler, `"demo/repo"`, "http://localhost")
			}
			hold := func(c context.Context) <-chan int {
				done := make(chan int, 1)
				go func() { done <- request(c).Code }()
				select {
				case <-entered:
				case <-ctx.Done():
					t.Fatal("slot not acquired")
				}
				return done
			}
			one := hold(first)
			two := hold(ctx)
			if w := request(ctx); w.Code != 429 || calls.Load() != 2 || !strings.Contains(w.Body.String(), "GITHUB_BUSY") {
				t.Fatalf("third request: HTTP %d, calls %d", w.Code, calls.Load())
			}
			if release == "cancel" {
				stop()
			} else {
				close(fail)
			}
			if <-one != 503 {
				t.Fatal("expected interrupted lookup")
			}
			if w := request(ctx); w.Code != 200 || calls.Load() != 3 || ctx.Err() != nil {
				t.Fatalf("slot not reused while second request pending: %d", w.Code)
			}
			cancel()
			if <-two != 503 {
				t.Fatal("second lookup did not stop")
			}
		})
	}
}
