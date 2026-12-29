//go:build linux

package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"io"
	"net/http"
	"net/url"
	"os"
	"path"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"golang.org/x/sys/unix"
)

type contentObservation struct {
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

func validVerification(q url.Values) bool {
	for _, vs := range q {
		if len(vs) != 1 || !utf8.ValidString(vs[0]) || strings.IndexFunc(vs[0], unicode.IsControl) >= 0 {
			return false
		}
	}
	rev := q.Get("revision")
	if _, err := hex.DecodeString(rev); err != nil || strings.ToLower(rev) != rev {
		return false
	}
	name, folder, after := q.Get("verify"), q.Get("folder"), q.Get("after")
	return comparisonPath(name) && path.Base(name) == name && (folder == "" || comparisonPath(folder)) &&
		(after == "" || comparisonPath(after) && path.Base(after) == after) && comparisonPath(path.Join(q.Get("source"), folder, name))
}

// prepareRestore already verified the complete archive, including the digest.
// Require exact membership on the requested page before touching Shared.
func (s *service) verifyPageFile(ctx context.Context, w http.ResponseWriter, r *http.Request, q url.Values, page snapshotPage, staged *os.File) {
	v := contentObservation{Plan: q.Get("plan"), Snapshot: q.Get("snapshot"), Source: q.Get("source"), Revision: q.Get("revision"), Folder: q.Get("folder"), After: q.Get("after"), Name: q.Get("verify"), Status: "unknown"}
	size := int64(-1)
	for _, e := range page.Entries {
		if e.Name == v.Name && !e.Directory {
			size = e.Size
		}
	}
	if size < 0 || size > copyLimit {
		http.Error(w, "File unavailable for comparison.", 422)
		return
	}
	if _, err := staged.Seek(0, io.SeekStart); err != nil {
		http.Error(w, "Comparison unavailable.", 500)
		return
	}
	entry, err := snapshotFile(ctx, staged, path.Join(v.Folder, v.Name), true)
	if comparisonCancelled(ctx, w) {
		return
	}
	if err != nil || entry.Size() != size {
		http.Error(w, "Invalid archive entry.", 422)
		return
	}
	s.mu.Lock()
	current := s.currentEntryCopy(q)
	s.mu.Unlock()
	if !current {
		http.Error(w, "Stale comparison.", 409)
		return
	}
	if !comparisonAllowed(r) {
		http.Error(w, "Comparison permissions required.", 403)
		return
	}
	v.Status = s.compareContent(ctx, path.Join(v.Source, v.Folder), v.Name, entry, size)
	v.ObservedAt = time.Now().UTC().Format(time.RFC3339Nano)
	s.sendComparison(ctx, w, r, q, v)
}

func contentSum(ctx context.Context, source io.Reader, size int64) ([sha256.Size]byte, bool) {
	var sum [sha256.Size]byte
	h := sha256.New()
	n, err := io.Copy(h, &boundedInput{ctx: ctx, reader: source, remaining: size})
	if err != nil || n != size || ctx.Err() != nil {
		return sum, false
	}
	h.Sum(sum[:0])
	return sum, true
}

// Pin the regular file before opening it for reading. Re-resolve the parent
// and name after hashing so replacing either cannot validate the old object.
func (s *service) compareContent(ctx context.Context, parent, name string, entry io.Reader, size int64) string {
	if ctx.Err() != nil || size < 0 || size > copyLimit {
		return "unknown"
	}
	dir, before, err := s.comparisonParent(parent)
	if err != nil {
		return "unknown"
	}
	defer unix.Close(dir)
	pin, err := metadataFD(dir, name, 0)
	if err != nil {
		return "unknown"
	}
	defer unix.Close(pin)
	first, err := metadata(pin)
	if err != nil || first.kind != unix.S_IFREG || first.size != size {
		return "unknown"
	}
	file, err := reopenPinned(pin)
	if err != nil {
		return "unknown"
	}
	defer file.Close()
	fd := int(file.Fd())
	if pinned, err := metadata(fd); err != nil || pinned != first {
		return "unknown"
	}
	expected, ok := contentSum(ctx, entry, size)
	if !ok {
		return "unknown"
	}
	if !s.stillCurrent(parent, name, before, first) {
		return "unknown"
	}
	actual, ok := contentSum(ctx, file, size)
	if !ok {
		return "unknown"
	}
	if last, err := metadata(fd); err != nil || last != first {
		return "unknown"
	}
	if !s.stillCurrent(parent, name, before, first) || ctx.Err() != nil {
		return "unknown"
	}
	if expected == actual {
		return "match"
	}
	return "different"
}

func (s *service) stillCurrent(parent, name string, before, first fileObservation) bool {
	check, now, err := s.comparisonParent(parent)
	if err != nil {
		return false
	}
	defer unix.Close(check)
	if now != before || observeFile(check, name) != first {
		return false
	}
	if end, err := metadata(check); err != nil || end != before {
		return false
	}
	return true
}
