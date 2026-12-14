package platform

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net"
	"net/http"
	"net/netip"
	"regexp"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"usecloudos/backend/internal/gateway"
)

const githubOrigin = "https://api.github.com/repos/"
const maxGithubBytes = 64 << 10

var githubRef = regexp.MustCompile(`^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}/[a-zA-Z0-9_.-]{1,100}$`)

func validGithubRef(ref string) bool {
	owner, name, _ := strings.Cut(ref, "/")
	return githubRef.MatchString(ref) && !strings.HasSuffix(owner, "-") && !strings.Contains(owner, "--") &&
		name != "." && name != ".." && !strings.HasSuffix(strings.ToLower(name), ".git")
}

// Resolve only the fixed API host, then dial the checked address directly.
// Never inherit an environment proxy, cookies or a caller-selected endpoint.
func githubTransport() *http.Transport {
	return &http.Transport{DisableCompression: true, DisableKeepAlives: true, MaxResponseHeaderBytes: 16 << 10,
		DialContext: func(ctx context.Context, _, address string) (net.Conn, error) {
			if address != "api.github.com:443" {
				return nil, errors.New("unexpected destination")
			}
			ips, err := net.DefaultResolver.LookupNetIP(ctx, "ip4", "api.github.com")
			if err != nil {
				return nil, err
			}
			for _, ip := range ips {
				if githubPublicIP(ip) {
					return (&net.Dialer{}).DialContext(ctx, "tcp4", netip.AddrPortFrom(ip, 443).String())
				}
			}
			return nil, errors.New("no public destination")
		}}
}

func githubPublicIP(ip netip.Addr) bool {
	if !ip.Is4() || !ip.IsGlobalUnicast() || ip.IsPrivate() {
		return false
	}
	for _, block := range []string{"0.0.0.0/8", "100.64.0.0/10", "192.0.0.0/24", "192.0.2.0/24", "192.88.99.0/24", "198.18.0.0/15", "198.51.100.0/24", "203.0.113.0/24", "240.0.0.0/4"} {
		if netip.MustParsePrefix(block).Contains(ip) {
			return false
		}
	}
	return true
}

type githubMetadata struct {
	FullName string `json:"full_name"`
	Branch   string `json:"default_branch"`
	Archived *bool  `json:"archived"`
	Fork     *bool  `json:"fork"`
}

// Only these four fields reach the UI. No remote text becomes a URL or command.
func publicMetadata(body io.Reader, ref string) (githubMetadata, bool) {
	var wire struct {
		githubMetadata
		Private    *bool  `json:"private"`
		Disabled   *bool  `json:"disabled"`
		Visibility string `json:"visibility"`
	}
	raw, err := io.ReadAll(io.LimitReader(body, maxGithubBytes+1))
	if err != nil || len(raw) > maxGithubBytes || !utf8.Valid(raw) || json.Unmarshal(raw, &wire) != nil ||
		wire.Private == nil || *wire.Private || wire.Disabled == nil || *wire.Disabled || wire.Visibility != "public" ||
		wire.Archived == nil || wire.Fork == nil || !validGithubRef(wire.FullName) || !strings.EqualFold(wire.FullName, ref) ||
		len(wire.Branch) == 0 || len(wire.Branch) > 255 || strings.ContainsAny(wire.Branch, " <>") ||
		strings.ContainsFunc(wire.Branch, func(r rune) bool { return !unicode.IsPrint(r) || r == utf8.RuneError }) {
		return githubMetadata{}, false
	}
	return wire.githubMetadata, true
}

func githubPreview(transport http.RoundTripper) http.Handler {
	client := http.Client{Transport: transport, Timeout: 7 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	active := make(chan struct{}, 2)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if !admin(w, r) {
			return
		}
		unsupported := func() { gateway.Error(w, 422, "GITHUB_UNSUPPORTED", "Unsupported repository metadata") }
		unavailable := func() { gateway.Error(w, 503, "GITHUB_UNAVAILABLE", "GitHub metadata unavailable") }
		limited := func() { gateway.Error(w, 429, "GITHUB_LIMIT", "Repository check limited") }
		var ref string
		raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 160))
		if r.Header.Get("Origin") == "" || r.Header.Get("Content-Type") != "application/json" || r.URL.RawQuery != "" ||
			err != nil || json.Unmarshal(raw, &ref) != nil || !validGithubRef(ref) {
			unsupported()
			return
		}
		select {
		case active <- struct{}{}:
			defer func() { <-active }()
		default:
			limited()
			return
		}
		req, err := http.NewRequestWithContext(r.Context(), http.MethodGet, githubOrigin+ref, nil)
		if err != nil {
			unsupported()
			return
		}
		req.Header.Set("Accept", "application/vnd.github+json")
		req.Header.Set("User-Agent", "useCloudOS-Store")
		resp, err := client.Do(req)
		if err != nil {
			unavailable()
			return
		}
		defer resp.Body.Close()
		switch status := resp.StatusCode; {
		case status == 404:
			gateway.Error(w, 404, "GITHUB_NOT_FOUND", "Public repository not found")
		case status == 429 || status == 403 && (resp.Header.Get("X-RateLimit-Remaining") == "0" || resp.Header.Get("Retry-After") != ""):
			limited()
		case status >= 300 && status < 400 || status == 451:
			unsupported()
		case status != 200:
			unavailable()
		default:
			media, _, _ := mime.ParseMediaType(resp.Header.Get("Content-Type"))
			if media != "application/json" || resp.Header.Get("Content-Encoding") != "" || resp.ContentLength > maxGithubBytes {
				unsupported()
				return
			}
			metadata, ok := publicMetadata(resp.Body, ref)
			if !ok {
				unsupported()
				return
			}
			JSON(w, 200, metadata)
		}
	})
}
