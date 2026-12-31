package gateway

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptrace"
	"net/textproto"
	"net/url"
	"reflect"
	"slices"
	"strings"
	"time"

	"usecloudos/backend/internal/auth"
	"usecloudos/backend/internal/registry"
)

// Constructed only by the exact Files route switch in ServeHTTP.
type filesCheck struct {
	public, private string
	timeout         time.Duration
	valid           func(*http.Request) bool
	project         func([]byte, url.Values) []byte
}

type filesReadPin struct {
	generation auth.SessionGeneration
	revision   [3]string
}

func (check filesCheck) application(app registry.Application) bool {
	m := app.Manifest
	if m.Metadata.ID != "files" || m.Metadata.Name != "Files" || m.Metadata.Version == "" ||
		app.Status != "running" || app.Trust != "verified" || app.PublisherKey == "" || app.PublisherRevoked ||
		app.Digest == "" || app.ContentDigest == "" || app.InstalledAt.IsZero() || app.UpdatedAt.IsZero() ||
		!app.Has(duplicateRead) || !slices.Contains(m.Permissions, duplicateRead) ||
		m.Runtime.Type != "native" || m.Backend == nil || m.Backend.Type != "native" || m.Backend.Socket != "files.sock" {
		return false
	}
	matches := 0
	for _, route := range m.Backend.Routes {
		if route.Path == check.private {
			return false
		}
		if route.Method != "GET" {
			continue
		}
		if strings.HasSuffix(route.Path, "/*") {
			prefix := strings.TrimSuffix(route.Path, "*")
			if strings.HasPrefix(check.public, prefix) || strings.HasPrefix(check.private, prefix) {
				return false
			}
		}
		if route.Path == check.public {
			if route.Permission != duplicateRead {
				return false
			}
			matches++
		}
	}
	return matches == 1
}

func (g Gateway) filesAuthority(ctx context.Context, app registry.Application, check filesCheck) (filesReadPin, time.Time, bool) {
	var none filesReadPin
	if g.FilesDB == nil || g.KeyAllowed == nil || !check.application(app) {
		return none, time.Time{}, false
	}
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	gen, ok := auth.ProtectedFilesReader(ctx, g.FilesDB.Pool)
	if !ok || !g.KeyAllowed(ctx, app.PublisherKey) {
		return none, time.Time{}, false
	}
	actor := auth.User(ctx)
	current, revision, until, err := g.FilesDB.FilesDuplicateSnapshot(ctx, actor.ID, actor.Username, actor.Role, actor.FamilySubject, gen.Bytes())
	// Use the entire decoded registry record, including the exact manifest,
	// installation, version, grants, revision, publisher and package digests.
	if err != nil || !reflect.DeepEqual(current, app) || ctx.Err() != nil || !time.Now().Before(until) {
		return none, time.Time{}, false
	}
	return filesReadPin{gen, revision}, until, true
}

// Never stream this request via the general proxy. Only Core can select the
// private path. No browser headers, additional grants or upstream errors,
// redirects, cookies, hints or response metadata cross this boundary.
func (g Gateway) filesCheck(w http.ResponseWriter, r *http.Request, app registry.Application, tr *http.Transport, check filesCheck) {
	fail := func(status int, code, message string) {
		if (check.public == folderComparePublic || check.public == treePublic || check.public == integrityPublic) && errors.Is(r.Context().Err(), context.DeadlineExceeded) {
			Error(w, 504, "INSIGHTS_TIMEOUT", "Folder check timed out")
			return
		}
		Error(w, status, code, message)
	}
	deny := func() { fail(403, "PERMISSION_DENIED", "Folder check access unavailable") }
	unavailable := func() { fail(503, "APP_UNAVAILABLE", "Folder check unavailable") }
	first, deadline, ok := g.filesAuthority(r.Context(), app, check)
	if !ok {
		deny()
		return
	}
	ctx, cancel := context.WithDeadline(r.Context(), deadline)
	defer cancel()
	ctx = httptrace.WithClientTrace(ctx, &httptrace.ClientTrace{Got1xxResponse: func(int, textproto.MIMEHeader) error { return errors.New("unexpected informational response") }})
	q := r.URL.Query()
	if check.public == duplicatePublic && !q.Has("hidden") {
		q.Set("hidden", "0")
	}
	req, err := http.NewRequestWithContext(ctx, "GET", "http://application"+check.private+"?"+q.Encode(), nil)
	if err != nil {
		unavailable()
		return
	}
	req.Header.Set("X-Usecloud-User", auth.User(ctx).ID)
	req.Header.Set("X-Usecloud-Permissions", duplicateRead)
	tr.DisableCompression = true
	tr.MaxResponseHeaderBytes = 16 << 10
	res, err := tr.RoundTrip(req)
	if err != nil {
		if !time.Now().Before(deadline) {
			deny()
			return
		}
		if errors.Is(ctx.Err(), context.DeadlineExceeded) {
			Error(w, 504, "INSIGHTS_TIMEOUT", "Folder check timed out")
			return
		}
		unavailable()
		return
	}
	defer res.Body.Close()
	if check.public == folderComparePublic || check.public == treePublic || check.public == integrityPublic {
		for _, key := range []string{"Content-Range", "Location", "Upgrade"} {
			if len(res.Header.Values(key)) != 0 {
				unavailable()
				return
			}
		}
	}
	if check.public == integrityPublic && (res.StatusCode == 409 || res.StatusCode == 413) {
		fail(res.StatusCode, "INTEGRITY_UNAVAILABLE", "File check unavailable")
		return
	}
	switch res.StatusCode {
	case 200:
	case 400, 403, 408, 429, 504:
		fail(res.StatusCode, "INSIGHTS_UNAVAILABLE", "Folder check unavailable")
		return
	default:
		unavailable()
		return
	}
	// net/http can use chunked transfer for a single large Write. Consume
	// through EOF under the same bound and reject late trailers as well.
	fixed := res.ContentLength > 0 && res.ContentLength <= duplicateMaxBody && len(res.TransferEncoding) == 0
	chunked := res.ContentLength == -1 && slices.Equal(res.TransferEncoding, []string{"chunked"})
	if (!fixed && !chunked) || len(res.Trailer) != 0 ||
		len(res.Header.Values("Trailer")) != 0 || len(res.Header.Values("Content-Encoding")) != 0 || !slices.Equal(res.Header.Values("Content-Type"), []string{"application/json"}) {
		unavailable()
		return
	}
	body, err := io.ReadAll(io.LimitReader(res.Body, duplicateMaxBody+1))
	if err != nil || len(res.Trailer) != 0 || fixed && int64(len(body)) != res.ContentLength {
		unavailable()
		return
	}
	body = check.project(body, q)
	if body == nil {
		unavailable()
		return
	}
	last, until, ok := g.filesAuthority(ctx, app, check)
	if !ok || first != last || ctx.Err() != nil || !time.Now().Before(until) || !time.Now().Before(deadline) {
		deny()
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(200)
	_, _ = w.Write(body)
}
