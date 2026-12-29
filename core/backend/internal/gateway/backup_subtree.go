package gateway

import (
	"archive/tar"
	"bytes"
	"context"
	"errors"
	"io"
	"io/fs"
	"net/http"
	"net/http/httptrace"
	"net/textproto"
	"net/url"
	"path"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode"

	"golang.org/x/text/cases"
	"golang.org/x/text/unicode/norm"
	"usecloudos/backend/internal/auth"
	"usecloudos/backend/internal/registry"
)

const subtreeInternal = "/internal/restore-subtree-v1"
const maxSubtreeBody = 9 << 20

var subtreePlan = regexp.MustCompile("^(default|[A-Z2-7]{26})$")
var subtreeSnapshot = regexp.MustCompile("^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$")
var subtreeRevision = regexp.MustCompile("^[0-9a-f]{64}$")

func subtreePath(name string) bool {
	if name == "." || len(name) > 4096 || !fs.ValidPath(name) || strings.ContainsAny(name, "\\:%") || strings.IndexFunc(name, unicode.IsControl) >= 0 || !norm.NFC.IsNormalString(name) || strings.Count(name, "/") >= 64 {
		return false
	}
	for part := range strings.SplitSeq(name, "/") {
		if len(part) > 255 || strings.HasPrefix(part, ".upload-") || strings.HasSuffix(part, ".") || strings.HasSuffix(part, " ") {
			return false
		}
	}
	return true
}

func validSubtreeRequest(r *http.Request, q url.Values) bool {
	if r.Method != "GET" || r.URL.EscapedPath() != "/api/apps/backup/restore" ||
		len(r.URL.RawQuery) > 8192 || strings.Count(r.URL.RawQuery, "&") != 6 || r.ContentLength != 0 || len(r.TransferEncoding) != 0 ||
		len(r.Trailer) != 0 || len(q) != 7 {
		return false
	}
	for name := range r.Header {
		switch strings.ToLower(name) {
		case "range", "expect", "upgrade", "trailer", "transfer-encoding":
			return false
		}
		if strings.HasPrefix(strings.ToLower(name), "if-") {
			return false
		}
	}
	for _, values := range q {
		if len(values) != 1 {
			return false
		}
	}
	// Both sentinels deliberately fail legacy file and multi-file selection.
	return q.Get("file") == "." && q.Get("pick") == "." &&
		subtreePlan.MatchString(q.Get("plan")) && subtreeSnapshot.MatchString(q.Get("snapshot")) &&
		subtreeRevision.MatchString(q.Get("revision")) && subtreePath(q.Get("source")) && subtreePath(q.Get("subtree"))
}

// Compare the entire wire encoding, including PAX metadata, padding and
// both end blocks. Reader.Next alone accepts truncated or trailing data.
type tarMatch []byte

func (m *tarMatch) Write(p []byte) (int, error) {
	if !bytes.HasPrefix(*m, p) {
		return 0, tar.ErrHeader
	}
	*m = (*m)[len(p):]
	return len(p), nil
}

func validSubtreeArchive(ctx context.Context, body []byte, root string) bool {
	if len(body) > maxSubtreeBody || !subtreePath(root) {
		return false
	}
	remaining := tarMatch(body)
	out := tar.NewWriter(&remaining)
	in := tar.NewReader(bytes.NewReader(body))
	dirs := map[string]bool{}
	seen := map[string]bool{}
	fold := cases.Fold()
	paths := 64 << 10
	data := int64(8 << 20)
	for ctx.Err() == nil {
		h, err := in.Next()
		if err == io.EOF {
			return dirs[root] && out.Close() == nil && len(remaining) == 0
		}
		if err != nil || len(seen) >= 256 || h.Size < 0 || h.Size > data {
			return false
		}
		mode := int64(0600)
		name := h.Name
		switch h.Typeflag {
		case tar.TypeDir:
			if h.Size != 0 || !strings.HasSuffix(name, "/") {
				return false
			}
			name = strings.TrimSuffix(name, "/")
			mode = 0700
		case tar.TypeReg:
		default:
			return false
		}
		paths -= len(h.Name)
		if paths < 0 || !subtreePath(name) || name != root && (!strings.HasPrefix(name, root+"/") || !dirs[path.Dir(name)]) {
			return false
		}
		key := fold.String(name)
		if seen[key] {
			return false
		}
		seen[key] = true
		dirs[name] = h.Typeflag == tar.TypeDir
		data -= h.Size
		canonical := &tar.Header{Name: h.Name, Typeflag: h.Typeflag, Size: h.Size, Mode: mode, Format: tar.FormatPAX}
		if out.WriteHeader(canonical) != nil {
			return false
		}
		if _, err = io.CopyN(out, in, h.Size); err != nil {
			return false
		}
	}
	return false
}

func (g Gateway) backupSubtree(w http.ResponseWriter, r *http.Request, q url.Values, pin registry.Application, tr *http.Transport) {
	w.Header().Set("Cache-Control", "no-store")
	fail := func(status int) { Error(w, status, "SUBTREE_UNAVAILABLE", "Folder download unavailable") }
	if !validSubtreeRequest(r, q) {
		fail(400)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 40*time.Second)
	defer cancel()
	gen, deadline, ok := g.compareAuthority(ctx, pin)
	if !ok {
		fail(403)
		return
	}
	ctx, stop := context.WithDeadline(ctx, deadline)
	defer stop()
	ctx = httptrace.WithClientTrace(ctx, &httptrace.ClientTrace{Got1xxResponse: func(int, textproto.MIMEHeader) error { return errors.New("unexpected informational response") }})
	req, err := http.NewRequestWithContext(ctx, "GET", "http://application"+subtreeInternal+"?"+q.Encode(), nil)
	if err != nil {
		fail(400)
		return
	}
	req.Header.Set("X-Usecloud-User", auth.User(ctx).ID)
	req.Header.Set("X-Usecloud-Permissions", "storage.shared.read,background.run")
	tr.DisableCompression = true
	tr.MaxResponseHeaderBytes = 16 << 10
	res, err := tr.RoundTrip(req)
	if err != nil {
		fail(503)
		return
	}
	defer res.Body.Close()
	switch res.StatusCode {
	case 200:
	case 400, 403, 404, 408, 409, 413, 422, 429, 504:
		fail(res.StatusCode)
		return
	default:
		fail(503)
		return
	}
	if res.ContentLength <= 0 || res.ContentLength > maxSubtreeBody || len(res.TransferEncoding) != 0 || len(res.Trailer) != 0 || !slices.Equal(res.Header.Values("Content-Type"), []string{"application/x-tar"}) {
		fail(503)
		return
	}
	for _, key := range []string{"Content-Range", "Content-Encoding", "Trailer", "Location", "Upgrade"} {
		if len(res.Header.Values(key)) != 0 {
			fail(503)
			return
		}
	}
	body := make([]byte, res.ContentLength)
	if _, err := io.ReadFull(res.Body, body); err != nil || !validSubtreeArchive(ctx, body, q.Get("subtree")) {
		fail(503)
		return
	}
	current, until, ok := g.compareAuthority(ctx, pin)
	if !ok || current != gen || ctx.Err() != nil || !time.Now().Before(deadline) || !time.Now().Before(until) {
		fail(403)
		return
	}
	w.Header().Set("Content-Type", "application/x-tar")
	w.Header().Set("Content-Length", strconv.Itoa(len(body)))
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Disposition", "attachment; filename=snapshot-folder.tar")
	w.WriteHeader(200)
	_, _ = w.Write(body)
}
