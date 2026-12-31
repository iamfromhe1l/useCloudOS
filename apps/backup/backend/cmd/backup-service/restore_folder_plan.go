//go:build linux

package main

import (
	"archive/tar"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"os"
	"path"
	"strconv"
	"strings"
	"time"

	"golang.org/x/sys/unix"
)

const folderPlanInternal = "/internal/restore-folder-plan-v1"

type folderPlan struct {
	Plan        string `json:"plan"`
	Source      string `json:"source"`
	Snapshot    string `json:"snapshot"`
	Revision    string `json:"revision"`
	Folder      string `json:"folder"`
	Target      string `json:"target"`
	Complete    bool   `json:"complete"`
	Files       int    `json:"files"`
	Directories int    `json:"directories"`
	Bytes       int64  `json:"bytes"`
}

func folderPlanKey(key string) bool {
	key = strings.TrimSpace(key)
	return strings.EqualFold(key, "folderPlan") || strings.EqualFold(key, "target")
}

func (s *service) folderPlanQuery(r *http.Request) (url.Values, bool) {
	raw := r.URL.RawQuery
	if len(raw) > maxSelectionQuery || strings.Count(raw, "&") != 8 || r.URL.EscapedPath() != folderPlanInternal {
		return nil, false
	}
	for k := range r.Header {
		k = strings.ToLower(k)
		if strings.HasPrefix(k, "if-") || k == "trailer" || k == "transfer-encoding" {
			return nil, false
		}
	}
	for field := range strings.SplitSeq(raw, "&") {
		k, _, _ := strings.Cut(field, "=")
		if strings.Contains(k, "%") {
			return nil, false
		}
	}
	q, err := url.ParseQuery(raw)
	if err != nil || len(q) != 9 || q.Get("folderPlan") != "1" || !searchSnapshotID.MatchString(q.Get("snapshot")) ||
		strings.Count(q.Get("source"), "/") >= maxArchiveDepth || strings.Count(q.Get("target"), "/") >= maxArchiveDepth-1 ||
		!comparisonPath(q.Get("folder")) || !safeTreePath(q.Get("source")) ||
		!safeTreePath(q.Get("target")) || !comparisonPath(q.Get("target")) {
		return nil, false
	}
	for part := range strings.SplitSeq(q.Get("target"), "/") {
		if strings.HasPrefix(part, ".") {
			return nil, false
		}
	}
	return q, s.validFolderSelection(r, q, folderPlanInternal, "folder", 9)
}

// Test exactly one Shared name. ENOENT on the parent, a link or any
// inconclusive lookup is never evidence that a new root is available.
func (s *service) vacantRoot(target string) (int, fileObservation, bool) {
	fd, before, err := s.comparisonParent(path.Dir(target))
	if err != nil {
		return -1, fileObservation{}, false
	}
	var st unix.Stat_t
	err = unix.Fstatat(fd, path.Base(target), &st, unix.AT_SYMLINK_NOFOLLOW)
	after, statErr := metadata(fd)
	if err != unix.ENOENT || statErr != nil || before != after {
		unix.Close(fd)
		return -1, fileObservation{}, false
	}
	return fd, before, true
}

func summarizeFolder(ctx context.Context, f *os.File, q url.Values) ([]byte, int) {
	v := folderPlan{Plan: q.Get("plan"), Source: q.Get("source"), Snapshot: q.Get("snapshot"), Revision: q.Get("revision"), Folder: q.Get("folder"), Target: q.Get("target"), Complete: true}
	remainingNames := subtreeNames
	err := walkSubtree(ctx, f, v.Folder, func(h *tar.Header, _ int64) error {
		name := strings.TrimSuffix(h.Name, "/")
		mapped := v.Target + strings.TrimPrefix(name, v.Folder)
		remainingNames -= len(mapped)
		depth := 1 + strings.Count(mapped, "/")
		if h.Typeflag == tar.TypeDir {
			remainingNames--
			depth++
		}
		if remainingNames < 0 || depth > maxArchiveDepth {
			return errSubtreeLimit
		}
		if !comparisonPath(mapped) || !comparisonPath(name) {
			return errInvalidArchive
		}
		if h.Typeflag == tar.TypeDir {
			v.Directories++
		} else {
			v.Files++
			v.Bytes += h.Size
		}
		return nil
	})
	if errors.Is(err, errSubtreeLimit) {
		return nil, 413
	}
	if errors.Is(err, errArchiveMissing) {
		return nil, 409
	}
	if err != nil {
		return nil, 422
	}
	body, err := json.Marshal(v)
	if err != nil || len(body) > 64<<10 {
		return nil, 413
	}
	return body, 200
}

func (s *service) restoreFolderPlan(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	fail := func(status int) { http.Error(w, "Folder preview unavailable.", status) }
	q, ok := s.folderPlanQuery(r)
	if !ok {
		fail(400)
		return
	}
	users := r.Header.Values("X-Usecloud-User")
	if len(users) != 1 || strings.TrimSpace(users[0]) == "" || strings.ContainsAny(users[0], ",\r\n") || !comparisonAllowed(r) {
		fail(403)
		return
	}
	if !s.limits.download.acquire() {
		fail(409)
		return
	}
	defer s.limits.download.release()
	ctx, cancel := context.WithTimeout(r.Context(), 35*time.Second)
	defer cancel()
	deadline, _ := ctx.Deadline()
	_ = http.NewResponseController(w).SetWriteDeadline(deadline)
	if comparisonCancelled(ctx, w) {
		return
	}
	s.mu.Lock()
	currentRevision := s.currentEntryCopy(q)
	s.mu.Unlock()
	if !currentRevision {
		fail(409)
		return
	}
	// Pin the directory across staging so a replaced parent cannot be reused.
	target := q.Get("target")
	fd, before, ok := s.vacantRoot(target)
	if !ok {
		fail(409)
		return
	}
	defer unix.Close(fd)
	remaining := int64(maxSource)
	f, _, status, err := s.prepareRestoreBounded(ctx, q.Get("snapshot"), true, nil, false, q.Get("source"), q, &remaining)
	var body []byte
	if err == nil {
		body, status = summarizeFolder(ctx, f, q)
		f.Close()
	}
	if comparisonCancelled(ctx, w) {
		return
	}
	if status != 200 || body == nil {
		if status == 200 {
			status = 503
		}
		fail(status)
		return
	}
	current, after, ok := s.vacantRoot(target)
	if !ok {
		fail(409)
		return
	}
	defer unix.Close(current)
	s.mu.Lock()
	valid := s.currentEntryCopy(q)
	s.mu.Unlock()
	if comparisonCancelled(ctx, w) {
		return
	}
	if !valid || before != after {
		fail(409)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Content-Length", strconv.Itoa(len(body)))
	_, _ = w.Write(body)
}
