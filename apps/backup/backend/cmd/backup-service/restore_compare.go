//go:build linux

package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"unicode"

	"golang.org/x/sys/unix"
)

const compareInternal = "/internal/restore-compare-v1"

type comparedFile struct {
	Name        string `json:"name"`
	Status      string `json:"status"`
	CurrentSize *int64 `json:"currentSize,omitempty"`
}
type pageComparison struct {
	Plan     string         `json:"plan"`
	Snapshot string         `json:"snapshot"`
	Source   string         `json:"source"`
	Revision string         `json:"revision"`
	Folder   string         `json:"folder"`
	After    string         `json:"after"`
	Files    []comparedFile `json:"files"`
}
type comparedPage struct {
	snapshotPage
	Comparison pageComparison `json:"comparison"`
}

func comparisonAllowed(r *http.Request) bool {
	headers := r.Header.Values("X-Usecloud-Permissions")
	if len(headers) != 1 {
		return false
	}
	grants := strings.Split(headers[0], ",")
	return slices.Contains(grants, "storage.shared.read") && slices.Contains(grants, "background.run")
}

func (s *service) validCompare(r *http.Request, q url.Values) bool {
	id := s.id
	if id == "" {
		id = legacyPlanID
	}
	if r.Method != "GET" || len(r.URL.RawQuery) > maxSelectionQuery || q.Get("plan") != id || q.Get("compare") != "1" || q.Get("browse") != "1" || q.Get("snapshot") == "" || len(q.Get("revision")) != 64 || !comparisonPath(q.Get("source")) {
		return false
	}
	for key, values := range q {
		if len(values) != 1 {
			return false
		}
		switch key {
		case "verify":
			if !validVerification(q) {
				return false
			}
		case "browse", "compare", "plan", "source", "snapshot", "revision", "folder", "after":
		default:
			return false
		}
	}
	return true
}

func comparisonPath(name string) bool {
	if len(name) > 4096 || !validSnapshotPath(name) || strings.Contains(name, "%") || strings.IndexFunc(name, unicode.IsControl) >= 0 {
		return false
	}
	for part := range strings.SplitSeq(name, "/") {
		if len(part) > 255 || strings.HasPrefix(part, ".upload-") {
			return false
		}
	}
	return true
}

func comparisonCancelled(ctx context.Context, w http.ResponseWriter) bool {
	if ctx.Err() == nil {
		return false
	}
	status := 408
	if errors.Is(ctx.Err(), context.DeadlineExceeded) {
		status = 504
	}
	http.Error(w, "Comparison interrupted.", status)
	return true
}

func (s *service) comparePage(ctx context.Context, w http.ResponseWriter, r *http.Request, q url.Values, page snapshotPage) {
	c := pageComparison{Plan: q.Get("plan"), Snapshot: q.Get("snapshot"), Source: q.Get("source"), Revision: q.Get("revision"), Folder: q.Get("folder"), After: q.Get("after"), Files: []comparedFile{}}
	for _, entry := range page.Entries {
		if !entry.Directory {
			c.Files = append(c.Files, comparedFile{Name: entry.Name, Status: "unknown"})
		}
	}
	parent := c.Source
	if c.Folder != "" {
		parent += "/" + c.Folder
	}
	if comparisonPath(parent) {
		s.observePage(ctx, parent, page, c.Files)
	}
	s.sendComparison(ctx, w, r, q, comparedPage{page, c})
}

func (s *service) sendComparison(ctx context.Context, w http.ResponseWriter, r *http.Request, q url.Values, result any) {
	body, err := json.Marshal(result)
	if err != nil {
		http.Error(w, "Comparison unavailable.", 500)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	if comparisonCancelled(ctx, w) {
		return
	}
	if !comparisonAllowed(r) {
		http.Error(w, "Comparison permissions required.", 403)
		return
	}
	s.mu.Lock()
	current := s.currentEntryCopy(q)
	s.mu.Unlock()
	if comparisonCancelled(ctx, w) {
		return
	}
	if !current {
		http.Error(w, "Snapshot comparison is stale.", 409)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Content-Length", strconv.Itoa(len(body)))
	w.WriteHeader(200)
	_, _ = w.Write(body)
}

// Observe only names supplied by the authenticated archive page. A missing
// parent or a changed directory invalidates even apparently absent entries.
func (s *service) observePage(ctx context.Context, parent string, page snapshotPage, files []comparedFile) {
	fd, before, err := s.comparisonParent(parent)
	if err != nil {
		return
	}
	defer unix.Close(fd)
	observations := make([]fileObservation, 0, len(files))
	for _, f := range files {
		if ctx.Err() != nil {
			return
		}
		observations = append(observations, observeFile(fd, f.Name))
	}
	s.confirmPage(ctx, parent, before, observations, page, files)
}

type fileObservation struct {
	dev, ino uint64
	changed  unix.Timespec
	size     int64
	kind     uint32
	absent   bool
}

func metadata(fd int) (fileObservation, error) {
	var st unix.Stat_t
	err := unix.Fstat(fd, &st)
	return fileObservation{dev: st.Dev, ino: st.Ino, changed: st.Ctim, size: st.Size, kind: st.Mode & unix.S_IFMT}, err
}

func metadataFD(root int, name string, flags uint64) (int, error) {
	return unix.Openat2(root, name, &unix.OpenHow{Flags: unix.O_PATH | unix.O_CLOEXEC | flags, Resolve: unix.RESOLVE_BENEATH | unix.RESOLVE_NO_SYMLINKS | unix.RESOLVE_NO_XDEV})
}

func (s *service) comparisonParent(name string) (int, fileObservation, error) {
	root, err := unix.Open(s.root, unix.O_PATH|unix.O_DIRECTORY|unix.O_CLOEXEC|unix.O_NOFOLLOW, 0)
	if err != nil {
		return -1, fileObservation{}, err
	}
	defer unix.Close(root)
	fd, err := metadataFD(root, name, unix.O_DIRECTORY)
	if err != nil {
		return -1, fileObservation{}, err
	}
	info, err := metadata(fd)
	if err != nil {
		unix.Close(fd)
	}
	return fd, info, err
}

func observeFile(parent int, name string) fileObservation {
	if !comparisonPath(name) || strings.Contains(name, "/") {
		return fileObservation{}
	}
	fd, err := metadataFD(parent, name, 0)
	if err != nil {
		return lookupFailure(err)
	}
	defer unix.Close(fd)
	st, err := metadata(fd)
	if err != nil {
		return fileObservation{}
	}
	return st
}

func (s *service) confirmPage(ctx context.Context, parent string, before fileObservation, first []fileObservation, page snapshotPage, files []comparedFile) {
	fd, now, err := s.comparisonParent(parent)
	if err != nil {
		return
	}
	defer unix.Close(fd)
	if before != now {
		return
	}
	checked := slices.Clone(files)
	i := 0
	for _, entry := range page.Entries {
		if ctx.Err() != nil {
			return
		}
		if entry.Directory {
			continue
		}
		f, was := &checked[i], first[i]
		i++
		item := observeFile(fd, f.Name)
		if item != was {
			continue
		}
		switch {
		case item.absent:
			f.Status = "missing"
		case item.kind == unix.S_IFDIR:
			f.Status = "type_changed"
		case item.kind == unix.S_IFREG && item.size >= 0 && item.size <= 1<<53-1:
			f.CurrentSize = &item.size
			f.Status = "size_changed"
			if item.size == entry.Size {
				f.Status = "same_size"
			}
		}
	}
	final, end, err := s.comparisonParent(parent)
	if err != nil {
		return
	}
	defer unix.Close(final)
	if before == end {
		copy(files, checked)
	}
}

// Only a leaf lookup under a pinned, revalidated parent can prove absence.
func lookupFailure(err error) fileObservation {
	return fileObservation{absent: errors.Is(err, unix.ENOENT)}
}
