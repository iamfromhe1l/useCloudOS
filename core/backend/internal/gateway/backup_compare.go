package gateway

import (
	"bytes"
	"context"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptrace"
	"net/textproto"
	"net/url"
	"path"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"usecloudos/backend/internal/auth"
	"usecloudos/backend/internal/registry"
)

const compareInternal = "/internal/restore-compare-v1"
const maxComparisonBody = 512 << 10

func validComparisonQuery(r *http.Request) bool {
	if r.Method != "GET" || r.URL.EscapedPath() != "/api/apps/backup/restore" || r.ContentLength != 0 || len(r.TransferEncoding) != 0 || len(r.Trailer) != 0 || len(r.URL.RawQuery) > 8192 {
		return false
	}
	for _, h := range []string{"Range", "If-Range", "If-Match", "If-None-Match", "If-Modified-Since", "If-Unmodified-Since", "Upgrade", "Expect"} {
		if len(r.Header.Values(h)) != 0 {
			return false
		}
	}
	q, err := url.ParseQuery(r.URL.RawQuery)
	if err != nil || q.Get("browse") != "1" || q.Get("compare") != "1" || q.Get("plan") == "" || q.Get("snapshot") == "" || q.Get("source") == "" {
		return false
	}
	rev := q.Get("revision")
	if _, err := hex.DecodeString(rev); err != nil || len(rev) != 64 || strings.ToLower(rev) != rev {
		return false
	}
	for k, v := range q {
		if len(v) != 1 || !utf8.ValidString(v[0]) || strings.IndexFunc(v[0], unicode.IsControl) >= 0 {
			return false
		}
		switch k {
		case "plan", "snapshot", "revision", "compare", "browse":
		case "verify":
			if !validVerifyPaths(q) {
				return false
			}
		case "source", "folder", "after":
			name := v[0]
			if name != "" && (name == "." || path.Clean(name) != name || strings.HasPrefix(name, "/") || name == ".." || strings.HasPrefix(name, "../") || strings.ContainsAny(name, "\\:") || k == "after" && path.Base(name) != name) {
				return false
			}
		default:
			return false
		}
	}
	return true
}

func (g Gateway) compareAuthority(ctx context.Context, pin registry.Application) (auth.SessionGeneration, time.Time, bool) {
	var zero auth.SessionGeneration
	if g.CompareSession == nil || g.CompareSnapshot == nil || g.KeyAllowed == nil || pin.Manifest.Metadata.ID != "backup" || pin.InstalledAt.IsZero() || pin.UpdatedAt.IsZero() || pin.Digest == "" || pin.Trust != "verified" || pin.PublisherKey == "" || pin.PublisherRevoked || (pin.Status != "running" && pin.Status != "installed") {
		return zero, time.Time{}, false
	}
	// Bound each decision independently of the longer staging timeout.
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	gen, deadline, ok := g.CompareSession(ctx)
	if !ok || gen == zero || ctx.Err() != nil || !time.Now().Before(deadline) || !g.KeyAllowed(ctx, pin.PublisherKey) {
		return zero, time.Time{}, false
	}
	// No more external calls after this read. In particular a delayed session
	// lookup cannot let a previous grant or publisher decision survive.
	actor := auth.User(ctx)
	current, until, err := g.CompareSnapshot(ctx, actor.ID, actor.FamilySubject, gen.Bytes())
	if err != nil || current.Manifest.Metadata.ID != "backup" || current.Manifest.Metadata.Version != pin.Manifest.Metadata.Version ||
		current.Snapshot() != pin.Snapshot() || !current.InstalledAt.Equal(pin.InstalledAt) || current.ContentDigest != pin.ContentDigest ||
		current.Status != pin.Status || current.Trust != pin.Trust || current.PublisherKey != pin.PublisherKey || current.PublisherRevoked ||
		!slices.Equal(current.Grants, pin.Grants) || !current.Has("background.run") || !current.Has("storage.shared.read") {
		return zero, time.Time{}, false
	}
	for _, a := range []registry.Application{pin, current} {
		perm, ok := a.Manifest.RequiredPermission("GET", "/restore")
		if !ok || perm != "background.run" || a.Manifest.Runtime.Type != "native" || a.Manifest.Backend == nil || a.Manifest.Backend.Type != "native" || a.Manifest.Backend.Socket != "backup.sock" {
			return zero, time.Time{}, false
		}
	}
	if until.Before(deadline) {
		deadline = until
	}
	return gen, deadline, ctx.Err() == nil && time.Now().Before(deadline)
}

// Never use the streaming reverse proxy here. A fresh outbound request
// carries only the identity and grants chosen by Core. No upstream header,
// trailer, early hint or error body is forwarded to the browser.
func (g Gateway) backupCompare(w http.ResponseWriter, r *http.Request, pin registry.Application, tr *http.Transport) {
	w.Header().Set("Cache-Control", "no-store")
	deny := func() { Error(w, 403, "PERMISSION_DENIED", "Comparison access unavailable") }
	unavailable := func() { Error(w, 503, "APP_UNAVAILABLE", "Comparison unavailable") }
	if !validComparisonQuery(r) {
		Error(w, 400, "INVALID_QUERY", "Invalid comparison request")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 40*time.Second)
	defer cancel()
	gen, deadline, ok := g.compareAuthority(ctx, pin)
	if !ok {
		deny()
		return
	}
	ctx, stop := context.WithDeadline(ctx, deadline)
	defer stop()
	ctx = httptrace.WithClientTrace(ctx, &httptrace.ClientTrace{Got1xxResponse: func(int, textproto.MIMEHeader) error { return errors.New("unexpected informational response") }})
	req, err := http.NewRequestWithContext(ctx, "GET", "http://application"+compareInternal+"?"+r.URL.Query().Encode(), nil)
	if err != nil {
		unavailable()
		return
	}
	req.Header.Set("X-Usecloud-User", auth.User(ctx).ID)
	req.Header.Set("X-Usecloud-Permissions", strings.Join(pin.Grants, ","))
	tr.DisableCompression = true
	tr.MaxResponseHeaderBytes = 16 << 10
	started := time.Now()
	res, err := tr.RoundTrip(req)
	if err != nil {
		unavailable()
		return
	}
	defer res.Body.Close()
	switch res.StatusCode {
	case 200:
	case 400, 403, 404, 408, 409, 422, 504:
		Error(w, res.StatusCode, "COMPARISON_UNAVAILABLE", "Comparison unavailable")
		return
	default:
		unavailable()
		return
	}
	if res.ContentLength <= 0 || res.ContentLength > maxComparisonBody || len(res.TransferEncoding) != 0 || len(res.Trailer) != 0 ||
		len(res.Header.Values("Trailer")) != 0 || len(res.Header.Values("Content-Encoding")) != 0 || !slices.Equal(res.Header.Values("Content-Type"), []string{"application/json"}) {
		unavailable()
		return
	}
	body, err := io.ReadAll(io.LimitReader(res.Body, maxComparisonBody+1))
	if err != nil || int64(len(body)) != res.ContentLength || !validComparisonResponse(body, r.URL.Query(), started) {
		unavailable()
		return
	}
	current, until, ok := g.compareAuthority(ctx, pin)
	if !ok || current != gen || ctx.Err() != nil || !time.Now().Before(until) || !time.Now().Before(deadline) {
		deny()
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(200)
	_, _ = w.Write(body)
}

// Private v1 has one canonical encoding. Reject unknown or repeated fields,
// legacy browse responses, and results for a different request.
func validComparisonResponse(body []byte, q url.Values, started time.Time) bool {
	if q.Has("verify") {
		return validVerifyBody(body, q, started)
	}
	return validComparisonBody(body, q)
}

func validComparisonBody(body []byte, q url.Values) bool {
	var page struct {
		Entries []struct {
			Name      string `json:"name"`
			Directory bool   `json:"directory"`
			Size      int64  `json:"size"`
		} `json:"entries"`
		Next       string `json:"next,omitempty"`
		Comparison struct {
			Plan     string `json:"plan"`
			Snapshot string `json:"snapshot"`
			Source   string `json:"source"`
			Revision string `json:"revision"`
			Folder   string `json:"folder"`
			After    string `json:"after"`
			Files    []struct {
				Name        string `json:"name"`
				Status      string `json:"status"`
				CurrentSize *int64 `json:"currentSize,omitempty"`
			} `json:"files"`
		} `json:"comparison"`
	}
	if json.Unmarshal(body, &page) != nil {
		return false
	}
	c := page.Comparison
	if page.Entries == nil || len(page.Entries) > 100 || c.Files == nil || c.Plan != q.Get("plan") || c.Snapshot != q.Get("snapshot") || c.Source != q.Get("source") || c.Revision != q.Get("revision") || c.Folder != q.Get("folder") || c.After != q.Get("after") {
		return false
	}
	previous := c.After
	i := 0
	for _, e := range page.Entries {
		if e.Name <= previous || len(e.Name) > 255 || e.Name == "." || e.Name == ".." || strings.ContainsAny(e.Name, "/\\:") || strings.IndexFunc(e.Name, unicode.IsControl) >= 0 || e.Size < 0 || e.Size > 1<<53-1 {
			return false
		}
		previous = e.Name
		if e.Directory {
			continue
		}
		if i >= len(c.Files) || c.Files[i].Name != e.Name {
			return false
		}
		f := c.Files[i]
		i++
		switch f.Status {
		case "size_changed", "same_size":
			if f.CurrentSize == nil || *f.CurrentSize < 0 || *f.CurrentSize > 1<<53-1 || (*f.CurrentSize == e.Size) != (f.Status == "same_size") {
				return false
			}
		case "missing", "type_changed", "unknown":
			if f.CurrentSize != nil {
				return false
			}
		default:
			return false
		}
	}
	encoded, err := json.Marshal(page)
	return i == len(c.Files) && (page.Next == "" || len(page.Entries) == 100 && page.Next == previous) && err == nil && bytes.Equal(body, encoded)
}

// Verification takes a single basename, never a second source path.
func validVerifyPaths(q url.Values) bool {
	name, folder, after := q.Get("verify"), q.Get("folder"), q.Get("after")
	if strings.Contains(name, "/") || name == "" || name == "." || name == ".." || path.Base(name) != name || path.Base(after) != after && after != "" {
		return false
	}
	full := path.Join(q.Get("source"), folder, name)
	if len(full) > 4096 || len(after) > 255 {
		return false
	}
	for part := range strings.SplitSeq(full+"/"+after, "/") {
		if len(part) > 255 || strings.HasPrefix(part, ".upload-") || strings.ContainsAny(part, "\\:%") {
			return false
		}
	}
	return true
}

func validVerifyBody(body []byte, q url.Values, started time.Time) bool {
	var v struct {
		Plan       string `json:"plan"`
		Snapshot   string `json:"snapshot"`
		Source     string `json:"source"`
		Revision   string `json:"revision"`
		Folder     string `json:"folder"`
		After      string `json:"after"`
		Name       string `json:"name"`
		Status     string `json:"status"`
		ObservedAt string `json:"observedAt"`
	}
	if json.Unmarshal(body, &v) != nil || v.Plan != q.Get("plan") || v.Snapshot != q.Get("snapshot") || v.Source != q.Get("source") || v.Revision != q.Get("revision") || v.Folder != q.Get("folder") || v.After != q.Get("after") || v.Name != q.Get("verify") {
		return false
	}
	if v.Status != "match" && v.Status != "different" && v.Status != "unknown" {
		return false
	}
	at, err := time.Parse(time.RFC3339Nano, v.ObservedAt)
	if err != nil || at.IsZero() || at.Before(started) || at.After(time.Now()) || at.UTC().Format(time.RFC3339Nano) != v.ObservedAt {
		return false
	}
	encoded, err := json.Marshal(v)
	return err == nil && bytes.Equal(body, encoded)
}
