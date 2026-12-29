//go:build linux

package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

const (
	searchInternal = "/internal/restore-search-v1"
	searchNames    = 64 << 10
	searchBody     = 256 << 10
)

var searchSnapshotID = regexp.MustCompile("^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$")
var searchRevision = regexp.MustCompile("^[a-f0-9]{64}$")

type searchMatch struct {
	Path string `json:"path"`
	Kind string `json:"kind"`
	Size int64  `json:"size"`
}
type searchResult struct {
	Plan     string        `json:"plan"`
	Source   string        `json:"source"`
	Snapshot string        `json:"snapshot"`
	Revision string        `json:"revision"`
	Query    string        `json:"query"`
	Complete bool          `json:"complete"`
	Matches  []searchMatch `json:"matches"`
}

func (s *service) searchQuery(r *http.Request) (url.Values, bool) {
	raw := r.URL.RawQuery
	if r.Method != "GET" || r.URL.EscapedPath() != searchInternal || r.ContentLength != 0 || len(r.TransferEncoding) != 0 || len(r.Trailer) != 0 || len(raw) > maxSelectionQuery || strings.Count(raw, "&") != 7 {
		return nil, false
	}
	for k := range r.Header {
		k = strings.ToLower(k)
		if strings.HasPrefix(k, "if-") || k == "range" || k == "expect" || k == "upgrade" || k == "trailer" || k == "transfer-encoding" {
			return nil, false
		}
	}
	for pair := range strings.SplitSeq(raw, "&") {
		key, _, ok := strings.Cut(pair, "=")
		if !ok || strings.Contains(key, "%") {
			return nil, false
		}
	}
	q, err := url.ParseQuery(raw)
	if err != nil || len(q) != 8 {
		return nil, false
	}
	id := s.id
	if id == "" {
		id = legacyPlanID
	}
	// Both invalid selection sentinels are mandatory even on the private route.
	term := q.Get("q")
	return q, q.Get("plan") == id && (id == legacyPlanID || planIDPattern.MatchString(id)) &&
		q.Get("file") == "." && q.Get("pick") == "." && q.Get("search") == "1" &&
		comparisonPath(q.Get("source")) && safeTreePath(q.Get("source")) && strings.Count(q.Get("source"), "/") < maxArchiveDepth &&
		searchSnapshotID.MatchString(q.Get("snapshot")) && searchRevision.MatchString(q.Get("revision")) &&
		len(term) <= 256 && strings.TrimSpace(term) != "" && utf8.ValidString(term) && strings.IndexFunc(term, unicode.IsControl) < 0
}

func (s *service) restoreSearch(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	q, ok := s.searchQuery(r)
	if !ok {
		http.Error(w, "Invalid search request.", 400)
		return
	}
	users := r.Header.Values("X-Usecloud-User")
	if len(users) != 1 || strings.TrimSpace(users[0]) == "" || strings.ContainsAny(users[0], ",\r\n") || !comparisonAllowed(r) {
		http.Error(w, "Search permissions required.", 403)
		return
	}
	if !s.limits.download.acquire() {
		http.Error(w, "Search busy.", 409)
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
	// This pins the revision under s.mu before staging, verifies every byte
	// and checks the parent tree. No trial history or search index is saved.
	remaining := int64(maxSource)
	f, _, status, err := s.prepareRestoreBounded(ctx, q.Get("snapshot"), true, nil, false, q.Get("source"), q, &remaining)
	var body []byte
	if err == nil {
		body, status = searchArchive(ctx, f, q)
		f.Close()
	}
	if comparisonCancelled(ctx, w) {
		return
	}
	if status != 200 {
		http.Error(w, "Snapshot search unavailable.", status)
		return
	}
	s.mu.Lock()
	current := s.currentEntryCopy(q)
	s.mu.Unlock()
	if comparisonCancelled(ctx, w) {
		return
	}
	if !current {
		http.Error(w, "Snapshot selection is stale.", 409)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Content-Length", strconv.Itoa(len(body)))
	_, _ = w.Write(body)
}

func searchArchive(ctx context.Context, f *os.File, q url.Values) ([]byte, int) {
	result := searchResult{q.Get("plan"), q.Get("source"), q.Get("snapshot"), q.Get("revision"), q.Get("q"), true, []searchMatch{}}
	term := strings.Map(treeFold, result.Query)
	budget := searchNames
	// Continue validation after a result limit so corrupt tails cannot pass.
	limited := false
	err := walkVerifiedTree(ctx, f, func(name, folded string, e snapshotEntry, _ int64) error {
		if !comparisonPath(name) {
			return errInvalidArchive
		}
		if limited || !strings.Contains(folded, term) {
			return nil
		}
		budget -= len(name)
		if len(result.Matches) >= archivePageSize || budget < 0 {
			limited = true
			return nil
		}
		kind := "file"
		if e.Directory {
			kind = "directory"
		}
		result.Matches = append(result.Matches, searchMatch{name, kind, e.Size})
		return nil
	})
	if errors.Is(err, errDiffLimit) {
		return nil, 413
	}
	if err != nil {
		return nil, 422
	}
	if limited {
		return nil, 413
	}
	sort.Slice(result.Matches, func(i, j int) bool { return result.Matches[i].Path < result.Matches[j].Path })
	body, err := json.Marshal(result)
	if err != nil || len(body) > searchBody {
		return nil, 413
	}
	return body, 200
}
