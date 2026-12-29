//go:build linux

package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"os"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

const (
	diffInternal  = "/internal/restore-diff-v1"
	diffBodyLimit = 512 << 10
	diffChanges   = 256
	diffNames     = 64 << 10
)

var errDiffLimit = errors.New("snapshot comparison exceeds limits")

type diffResult struct {
	Plan         string       `json:"plan"`
	Source       string       `json:"source"`
	From         string       `json:"from"`
	FromRevision string       `json:"fromRevision"`
	To           string       `json:"to"`
	ToRevision   string       `json:"toRevision"`
	Complete     bool         `json:"complete"`
	Summary      diffSummary  `json:"summary"`
	Changes      []diffChange `json:"changes"`
}
type diffSummary struct {
	Added       int `json:"added"`
	Removed     int `json:"removed"`
	Changed     int `json:"changed"`
	TypeChanged int `json:"typeChanged"`
	Unchanged   int `json:"unchanged"`
}
type diffChange struct {
	Path     string `json:"path"`
	Status   string `json:"status"`
	FromKind string `json:"fromKind,omitempty"`
	FromSize *int64 `json:"fromSize,omitempty"`
	ToKind   string `json:"toKind,omitempty"`
	ToSize   *int64 `json:"toSize,omitempty"`
}

func (s *service) diffQuery(r *http.Request) (url.Values, bool) {
	id := s.id
	if id == "" {
		id = legacyPlanID
	}
	raw := r.URL.RawQuery
	if r.Method != "GET" || r.URL.EscapedPath() != diffInternal || r.ContentLength != 0 || len(r.TransferEncoding) != 0 || len(r.Trailer) != 0 || len(raw) > maxSelectionQuery || strings.Count(raw, "&") != 8 {
		return nil, false
	}
	for _, h := range []string{"Range", "If-Range", "If-None-Match", "If-Match", "If-Modified-Since", "If-Unmodified-Since", "Upgrade", "Expect", "Trailer", "Transfer-Encoding"} {
		if len(r.Header.Values(h)) != 0 {
			return nil, false
		}
	}
	q, err := url.ParseQuery(raw)
	if err != nil || len(q) != 9 || q.Get("plan") != id || q.Get("file") != "." || q.Get("pick") != "." || q.Get("diff") != "1" || q.Get("from") == q.Get("to") || !comparisonPath(q.Get("source")) {
		return nil, false
	}
	for _, key := range []string{"plan", "source", "from", "fromRevision", "to", "toRevision", "file", "pick", "diff"} {
		v := q.Get(key)
		if len(q[key]) != 1 || strings.TrimSpace(v) == "" || !utf8.ValidString(v) || strings.IndexFunc(v, unicode.IsControl) >= 0 {
			return nil, false
		}
		if strings.HasSuffix(key, "Revision") {
			if _, err := hex.DecodeString(v); err != nil || len(v) != 64 || v != strings.ToLower(v) {
				return nil, false
			}
		}
	}
	return q, true
}

func (s *service) restoreDiff(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	q, ok := s.diffQuery(r)
	if !ok {
		http.Error(w, "Invalid comparison request.", 400)
		return
	}
	users := r.Header.Values("X-Usecloud-User")
	if len(users) != 1 || strings.TrimSpace(users[0]) == "" || strings.ContainsAny(users[0], ",\r\n") || !comparisonAllowed(r) {
		http.Error(w, "Comparison permissions required.", 403)
		return
	}
	if !s.limits.download.acquire() {
		http.Error(w, "Comparison busy.", 409)
		return
	}
	defer s.limits.download.release()
	ctx, cancel := context.WithTimeout(r.Context(), 35*time.Second)
	defer cancel()
	deadline, _ := ctx.Deadline()
	_ = http.NewResponseController(w).SetWriteDeadline(deadline)
	point := func(side string) url.Values {
		return url.Values{"snapshot": {q.Get(side)}, "revision": {q.Get(side + "Revision")}, "source": {q.Get("source")}}
	}
	a, b := point("from"), point("to")
	current := func() bool {
		s.mu.Lock()
		defer s.mu.Unlock()
		return s.currentEntryCopy(a) && s.currentEntryCopy(b)
	}
	remaining := int64(maxSource)
	var first diffIndex
	var body []byte
	for _, p := range []url.Values{a, b} {
		if !current() {
			http.Error(w, "Snapshot selection is stale.", 409)
			return
		}
		if comparisonCancelled(ctx, w) {
			return
		}
		index, status := s.readDiff(ctx, p, &remaining, first)
		if comparisonCancelled(ctx, w) {
			return
		}
		if status != 200 {
			http.Error(w, "Comparison unavailable.", status)
			return
		}
		if first == nil {
			first = index
			continue
		}
		body, status = encodeDiff(ctx, q, first, index)
		if comparisonCancelled(ctx, w) {
			return
		}
		if status != 200 {
			http.Error(w, "Comparison unavailable.", status)
			return
		}
	}
	if !current() {
		http.Error(w, "Snapshot selection is stale.", 409)
		return
	}
	if comparisonCancelled(ctx, w) {
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Content-Length", strconv.Itoa(len(body)))
	_, _ = w.Write(body)
}

type diffItem struct {
	kind string
	size int64
	hash [sha256.Size]byte
}
type diffIndex map[string]diffItem

// Close each unlinked stage before starting the next repository operation.
func (s *service) readDiff(ctx context.Context, p url.Values, remaining *int64, first diffIndex) (diffIndex, int) {
	f, _, status, err := s.prepareRestoreBounded(ctx, p.Get("snapshot"), true, nil, false, p.Get("source"), p, remaining)
	if err != nil {
		return nil, status
	}
	defer f.Close()
	index, err := indexDiff(ctx, f, first)
	if errors.Is(err, errDiffLimit) {
		return nil, 413
	}
	if err != nil {
		return nil, 422
	}
	return index, 200
}

// walkVerifiedTree shares framing, path and alias checks across diff and
// search. The caller must first verify the entire digest and parent tree.
func walkVerifiedTree(ctx context.Context, f *os.File, visit func(string, string, snapshotEntry, int64) error) error {
	if err := checkSubtreeFrames(ctx, f); err != nil {
		return err
	}
	seen := map[string]bool{}
	budget := subtreeIndex
	return scanSnapshotChecked(ctx, f, subtreeHeader, func(name string, e snapshotEntry, offset int64) error {
		budget -= len(name)
		if budget < 0 {
			return errDiffLimit
		}
		if !safeTreePath(name) {
			return errInvalidArchive
		}
		key := strings.Map(treeFold, name)
		if seen[key] {
			return errInvalidArchive
		}
		seen[key] = true
		return visit(name, key, e, offset)
	})
}

func indexDiff(ctx context.Context, f *os.File, first diffIndex) (diffIndex, error) {
	result := diffIndex{}
	buf := make([]byte, 32<<10)
	err := walkVerifiedTree(ctx, f, func(name, _ string, e snapshotEntry, offset int64) error {
		item := diffItem{kind: "file", size: e.Size}
		old, ok := first[name]
		if e.Directory {
			item.kind = "directory"
		} else if first == nil || ok && old.kind == "file" && old.size == e.Size {
			// ReadAt via SectionReader leaves the TAR cursor unchanged.
			h := sha256.New()
			n, err := io.CopyBuffer(h, &boundedInput{ctx: ctx, reader: io.NewSectionReader(f, offset, e.Size), remaining: e.Size}, buf)
			if err != nil || n != e.Size {
				return errInvalidArchive
			}
			copy(item.hash[:], h.Sum(nil))
		}
		result[name] = item
		return nil
	})
	if err != nil {
		return nil, err
	}
	return result, ctx.Err()
}

func encodeDiff(ctx context.Context, q url.Values, a, b diffIndex) ([]byte, int) {
	d := diffResult{Plan: q.Get("plan"), Source: q.Get("source"), From: q.Get("from"), FromRevision: q.Get("fromRevision"), To: q.Get("to"), ToRevision: q.Get("toRevision"), Complete: true, Changes: []diffChange{}}
	names := diffNames
	add := func(change diffChange) bool {
		names -= len(change.Path)
		if names < 0 || len(d.Changes) >= diffChanges {
			return false
		}
		d.Changes = append(d.Changes, change)
		return true
	}
	for name, x := range a {
		if ctx.Err() != nil {
			return nil, 503
		}
		y, exists := b[name]
		c := diffChange{Path: name, FromSize: &x.size}
		switch {
		case !exists:
			c.Status = "removed"
			c.FromKind = x.kind
			d.Summary.Removed++
		case x.kind != y.kind:
			c.Status = "typeChanged"
			c.FromKind = x.kind
			c.ToKind = y.kind
			c.ToSize = &y.size
			d.Summary.TypeChanged++
		case x != y:
			c.Status = "changed"
			c.ToSize = &y.size
			d.Summary.Changed++
		default:
			d.Summary.Unchanged++
			continue
		}
		if !add(c) {
			return nil, 413
		}
	}
	for name, y := range b {
		if ctx.Err() != nil {
			return nil, 503
		}
		if _, exists := a[name]; exists {
			continue
		}
		if !add(diffChange{Path: name, Status: "added", ToKind: y.kind, ToSize: &y.size}) {
			return nil, 413
		}
		d.Summary.Added++
	}
	sort.Slice(d.Changes, func(i, j int) bool { return d.Changes[i].Path < d.Changes[j].Path })
	body, err := json.Marshal(d)
	if err != nil || len(body) > diffBodyLimit {
		return nil, 413
	}
	return body, 200
}
