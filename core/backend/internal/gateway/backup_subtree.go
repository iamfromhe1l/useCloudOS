package gateway

import (
	"archive/tar"
	"bytes"
	"context"
	"errors"
	"io"
	"io/fs"
	"mime"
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

func subtreePath(name string) bool { return validArchivePath(name) && norm.NFC.IsNormalString(name) }

func validArchivePath(name string) bool {
	if name == "." || len(name) > 4096 || !fs.ValidPath(name) || strings.ContainsAny(name, "\\:%") || strings.IndexFunc(name, unicode.IsControl) >= 0 || strings.Count(name, "/") >= 64 {
		return false
	}
	for part := range strings.SplitSeq(name, "/") {
		if len(part) > 255 || strings.HasPrefix(part, ".upload-") || strings.HasSuffix(part, ".") || strings.HasSuffix(part, " ") {
			return false
		}
	}
	return true
}

func restoreFields(r *http.Request, q url.Values, fields int) bool {
	if r.Method != "GET" || r.URL.EscapedPath() != "/api/apps/backup/restore" ||
		len(r.URL.RawQuery) > 8192 || strings.Count(r.URL.RawQuery, "&") != fields-1 || r.ContentLength != 0 || len(r.TransferEncoding) != 0 ||
		len(r.Trailer) != 0 || len(q) != fields {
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
	return true
}

func validRestoreEnvelope(r *http.Request, q url.Values, fields int) bool {
	// Both sentinels deliberately fail legacy file and multi-file selection.
	return restoreFields(r, q, fields) && q.Get("file") == "." && q.Get("pick") == "." &&
		subtreePlan.MatchString(q.Get("plan")) && subtreePath(q.Get("source"))
}

func validSubtreeRequest(r *http.Request, q url.Values) bool {
	return validRestoreEnvelope(r, q, 7) && subtreeSnapshot.MatchString(q.Get("snapshot")) &&
		subtreeRevision.MatchString(q.Get("revision")) && subtreePath(q.Get("subtree"))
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

type stagedRestore struct {
	route, media, code, message string
	limit                       int64
	entrySize                   *int64 // only copy=entry permits a zero-length response
	validate                    func(context.Context, []byte) bool
}

func (g Gateway) backupSubtree(w http.ResponseWriter, r *http.Request, q url.Values, pin registry.Application, tr *http.Transport) {
	if !validSubtreeRequest(r, q) {
		w.Header().Set("Cache-Control", "no-store")
		Error(w, 400, "SUBTREE_UNAVAILABLE", "Folder download unavailable")
		return
	}
	g.serveStagedRestore(w, r, q, pin, tr, stagedRestore{
		route: subtreeInternal, media: "application/x-tar", limit: maxSubtreeBody,
		code: "SUBTREE_UNAVAILABLE", message: "Folder download unavailable",
		validate: func(ctx context.Context, b []byte) bool { return validSubtreeArchive(ctx, b, q.Get("subtree")) },
	})
}

// Only explicitly selected restore modes use this boundary. Nothing from the staged
// body is released before both validation and the second live authority check.
func (g Gateway) serveStagedRestore(w http.ResponseWriter, r *http.Request, q url.Values, pin registry.Application, tr *http.Transport, mode stagedRestore) {
	w.Header().Set("Cache-Control", "no-store")
	ctx, cancel := context.WithTimeout(r.Context(), 40*time.Second)
	fail := func(status int) {
		if (mode.route == searchInternal || mode.route == folderPlanInternal) && errors.Is(ctx.Err(), context.DeadlineExceeded) {
			status = 504
		}
		Error(w, status, mode.code, mode.message)
	}
	defer cancel()
	gen, deadline, ok := g.compareAuthority(ctx, pin)
	if !ok {
		fail(403)
		return
	}
	ctx, stop := context.WithDeadline(ctx, deadline)
	defer stop()
	ctx = httptrace.WithClientTrace(ctx, &httptrace.ClientTrace{Got1xxResponse: func(int, textproto.MIMEHeader) error { return errors.New("unexpected informational response") }})
	req, err := http.NewRequestWithContext(ctx, "GET", "http://application"+mode.route+"?"+q.Encode(), nil)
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
	if status := res.StatusCode; status != http.StatusOK {
		if slices.Contains([]int{400, 403, 409, 413, 422, 504}, status) ||
			mode.route == diffInternal && status == 401 ||
			(mode.route == subtreeInternal || mode.entrySize != nil) && slices.Contains([]int{404, 408, 429}, status) {
			fail(status)
		} else {
			fail(503)
		}
		return
	}
	validLength := res.ContentLength > 0 && res.ContentLength <= mode.limit
	if mode.entrySize != nil {
		validLength = res.ContentLength == *mode.entrySize && res.ContentLength >= 0 && res.ContentLength <= mode.limit
	}
	if !validLength || len(res.TransferEncoding) != 0 || len(res.Trailer) != 0 ||
		!slices.Equal(res.Header.Values("Content-Type"), []string{mode.media}) {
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
	if _, err := io.ReadFull(res.Body, body); err != nil {
		fail(503)
		return
	}
	var checksum string
	if mode.entrySize != nil {
		checksum = entryDigest(body)
		if !slices.Equal(res.Header.Values(entryChecksum), []string{checksum}) {
			fail(503)
			return
		}
	} else if !mode.validate(ctx, body) {
		fail(503)
		return
	}
	current, until, ok := g.compareAuthority(ctx, pin)
	if !ok || current != gen || ctx.Err() != nil || !time.Now().Before(deadline) || !time.Now().Before(until) {
		fail(403)
		return
	}
	w.Header().Set("Content-Type", mode.media)
	w.Header().Set("Content-Length", strconv.Itoa(len(body)))
	w.Header().Set("X-Content-Type-Options", "nosniff")
	if mode.entrySize != nil {
		w.Header().Set(entryChecksum, checksum)
		w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": path.Base(q.Get("entry"))}))
	}
	if mode.route == subtreeInternal {
		w.Header().Set("Content-Disposition", "attachment; filename=snapshot-folder.tar")
	}
	w.WriteHeader(200)
	_, _ = w.Write(body)
}
