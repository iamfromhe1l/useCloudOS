package groupreview

import (
	"bufio"
	"context"
	"crypto/tls"
	"crypto/x509"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
)

const probeHost = "app-11111111111111111111111111111111.home.arpa"

func probe() *http.Request {
	r := httptest.NewRequest(http.MethodGet, "/", nil)
	r.Host = probeHost
	r.RemoteAddr = "192.168.1.7:51234"
	r.TLS = &tls.ConnectionState{HandshakeComplete: true, ServerName: r.Host}
	return r.WithContext(context.WithValue(r.Context(), http.LocalAddrContextKey, &net.TCPAddr{IP: net.IP{192, 168, 1, 2}, Port: 443}))
}

func TestRootProbe(t *testing.T) {
	for _, method := range []string{"GET", "HEAD"} {
		r := probe()
		r.Method = method
		r.Host += ":443"
		r.Header.Set("Accept", "text/html")
		conn, ok := rootProbe(r, probeHost)
		if !ok || conn.Peer.String() != "192.168.1.7" || conn.Local.String() != "192.168.1.2:443" || conn.Host != r.Host || conn.SNI != probeHost {
			t.Fatal(conn)
		}
	}
	for name, change := range map[string]func(*http.Request){
		"missing local":       func(r *http.Request) { *r = *r.WithContext(context.Background()) },
		"missing TLS":         func(r *http.Request) { r.TLS = nil },
		"no handshake":        func(r *http.Request) { r.TLS.HandshakeComplete = false },
		"wrong SNI":           func(r *http.Request) { r.TLS.ServerName = "core.home.arpa" },
		"unexpected ALPN":     func(r *http.Request) { r.TLS.NegotiatedProtocol = "h2" },
		"client identity":     func(r *http.Request) { r.TLS.PeerCertificates = []*x509.Certificate{{}} },
		"wrong port":          func(r *http.Request) { r.Context().Value(http.LocalAddrContextKey).(*net.TCPAddr).Port = 8443 },
		"non IPv4":            func(r *http.Request) { r.RemoteAddr = "[::ffff:192.168.1.7]:443" },
		"missing source port": func(r *http.Request) { r.RemoteAddr = "192.168.1.7:0" },
		"other protocol":      func(r *http.Request) { r.ProtoMajor = 2 },
		"missing URL":         func(r *http.Request) { r.URL = nil },
		"decoded path":        func(r *http.Request) { r.URL.Path = "/admin" },
		"encoded path":        func(r *http.Request) { r.URL.RawPath = "/%2f" },
		"authority":           func(r *http.Request) { r.URL.Host = probeHost },
		"userinfo":            func(r *http.Request) { r.URL.User = url.User("synthetic") },
		"query":               func(r *http.Request) { r.URL.RawQuery = "key=value" },
		"empty query":         func(r *http.Request) { r.URL.ForceQuery = true },
		"opaque":              func(r *http.Request) { r.URL.Opaque = "//core" },
		"fragment":            func(r *http.Request) { r.URL.Fragment = "route" },
		"stream":              func(r *http.Request) { r.Body = io.NopCloser(strings.NewReader("synthetic")) },
		"unknown length":      func(r *http.Request) { r.ContentLength = -1 },
		"framing":             func(r *http.Request) { r.TransferEncoding = []string{"chunked"} },
		"trailer":             func(r *http.Request) { r.Trailer = http.Header{"Cookie": {"synthetic"}} },
		"duplicate accept":    func(r *http.Request) { r.Header["Accept"] = []string{"*/*", "*/*"} },
		"injection":           func(r *http.Request) { r.Header["Accept"] = []string{"*/*\r\nHost: other"} },
	} {
		t.Run(name, func(t *testing.T) {
			r := probe()
			change(r)
			if _, ok := rootProbe(r, probeHost); ok {
				t.Fatal("accepted")
			}
		})
	}
	for _, name := range []string{"Host", "Authorization", "authorization", "Proxy-Authorization", "Cookie", "Set-Cookie", "X-Usecloud-User", "X-Usecloud-Role", "X-Usecloud-Permissions", "X-Usecloud-Family-Identity", "Forwarded", "X-Forwarded-For", "X-Forwarded-Host", "X-Original-URL", "X-Real-IP", "Origin", "Referer", "Connection", "Upgrade", "Content-Length", "Transfer-Encoding", "X-Api-Key", "Sec-WebSocket-Protocol"} {
		r := probe()
		r.Header[name] = []string{"synthetic"}
		if _, ok := rootProbe(r, probeHost); ok {
			t.Fatal(name)
		}
	}
	for _, target := range []string{"", "//", "//core.home.arpa", "/../", "/%2e%2e", "/%2F", "/api/v1/session", "/app-assets", "/?", "/?token=synthetic", "https://" + probeHost + "/", "/\\core", "*"} {
		r := probe()
		r.RequestURI = target
		if _, ok := rootProbe(r, probeHost); ok {
			t.Fatal(target)
		}
	}
	for _, method := range []string{"POST", "CONNECT", "OPTIONS", "TRACE", "get"} {
		r := probe()
		r.Method = method
		if _, ok := rootProbe(r, probeHost); ok {
			t.Fatal(method)
		}
	}
	for _, host := range []string{"", "core.home.arpa", probeHost + ".", probeHost + ":80", probeHost + ":0443", probeHost + "@other", probeHost + ":443:443", probeHost + ",other", strings.ToUpper(probeHost)} {
		r := probe()
		r.Host = host
		if _, ok := rootProbe(r, probeHost); ok {
			t.Fatal(host)
		}
	}
}

func TestCoreSeparation(t *testing.T) {
	if !separateCore("https://cloud.home.arpa", probeHost) {
		t.Fatal("distinct sibling")
	}
	for _, origin := range []string{"", "http://core", "https://", "https://core:443", "https://*.home.arpa", "https://core/", "https://core@other", "https://core.", "https://-core", "https://core..arpa", "https://core?", "https://home.arpa", "https://" + probeHost, "https://child." + probeHost} {
		if separateCore(origin, probeHost) {
			t.Fatal(origin)
		}
	}
}

// Exercise the HTTP parser boundary without a listener. A parser error is
// also a refusal, but the positive control must reach the comparison.
func TestOriginFormFromWire(t *testing.T) {
	for _, tc := range []struct {
		name, request, headers string
		match                  bool
	}{
		{"anonymous", "GET /", "Accept: text/html\r\n", true},
		{"absolute", "GET https://" + probeHost + "/", "", false},
		{"empty query", "GET /?", "", false},
		{"duplicate authority", "GET /", "Host: other.home.arpa\r\n", false},
		{"upgrade", "GET /", "Connection: Upgrade\r\nUpgrade: websocket\r\n", false},
		{"forwarded", "GET /", "X-Forwarded-Host: core.home.arpa\r\n", false},
		{"credentials", "GET /", "Cookie: synthetic=fixture\r\n", false},
		{"chunked", "GET /", "Transfer-Encoding: chunked\r\n", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			input := tc.request + " HTTP/1.1\r\nHost: " + probeHost + "\r\n" + tc.headers + "\r\n"
			req, err := http.ReadRequest(bufio.NewReader(strings.NewReader(input)))
			if err != nil {
				if tc.match {
					t.Fatal(err)
				}
				return
			}
			direct := probe()
			req.RemoteAddr, req.TLS = direct.RemoteAddr, direct.TLS
			if _, ok := rootProbe(req.WithContext(direct.Context()), probeHost); ok != tc.match {
				t.Fatalf("match=%v", ok)
			}
		})
	}
}
