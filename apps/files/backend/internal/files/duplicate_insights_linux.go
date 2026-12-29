package files

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"os"
	"slices"
	"strings"
	"time"
	"unicode"

	"golang.org/x/sys/unix"
)

const (
	duplicateFiles         = 1000
	duplicateResponseBytes = 256 << 10
	duplicatePaths         = 2 << 20
	duplicateReadBytes     = 128 << 20
	duplicateGroups        = 50
)

// Grouping receives only rechecked, distinct single-link candidates. Digests
// are never part of the response. Returned indices refer to the input slice.
type duplicateCandidate struct {
	path   string
	size   int64
	digest [sha256.Size]byte
}
type duplicateGrouping func(context.Context, []duplicateCandidate) ([][]int, error)

type duplicateGroup struct {
	Size  int64    `json:"size"`
	Paths []string `json:"paths"`
}
type duplicateTotals struct {
	Files          int              `json:"files"`
	DuplicateBytes int64            `json:"duplicateBytes"`
	Groups         []duplicateGroup `json:"groups"`
}
type duplicateResult struct {
	Path     string           `json:"path"`
	Hidden   bool             `json:"hidden"`
	Complete bool             `json:"complete"`
	Reason   string           `json:"reason,omitempty"`
	Totals   *duplicateTotals `json:"totals,omitempty"`
}

// Isolated until Core can recheck the original user's live session, Files
// installation and Shared grant before forwarding a buffered result. Never
// infer this authority from client headers. No route in Service.Handler.
type duplicateAuthority func(context.Context) bool

func (s *Service) duplicateInsights(authorize duplicateAuthority, group duplicateGrouping) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if r.Method != "GET" || r.URL.EscapedPath() != "/duplicate-insights" || len(r.URL.RawQuery) > 3*4096+32 || r.ContentLength != 0 || len(r.TransferEncoding) != 0 || len(r.Trailer) != 0 {
			failure(w, ErrPath)
			return
		}
		q, err := url.ParseQuery(r.URL.RawQuery)
		name := q.Get("path")
		hidden := q.Get("hidden") == "1"
		if err != nil || len(q["path"]) != 1 || len(q["hidden"]) > 1 || len(q) != 1+len(q["hidden"]) || q.Has("hidden") && !hidden && q.Get("hidden") != "0" || ValidatePath(name, false) != nil || strings.ContainsFunc(name, unicode.IsControl) || !hidden && strings.Contains("/"+name, "/.") {
			failure(w, ErrPath)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
		defer cancel()
		if authorize == nil || group == nil {
			failure(w, os.ErrPermission)
			return
		}
		if !duplicateAllowed(ctx, w, authorize) {
			return
		}
		result, err := s.findDuplicates(ctx, name, hidden, group, reopenPinned)
		if ctx.Err() != nil {
			duplicateInterrupted(w, ctx.Err())
			return
		}
		payload, marshalErr := json.Marshal(result)
		if marshalErr != nil || len(payload) > duplicateResponseBytes {
			payload, _ = json.Marshal(duplicateResult{Path: name, Hidden: hidden, Reason: "limit"})
		}
		if ctx.Err() != nil {
			duplicateInterrupted(w, ctx.Err())
			return
		}
		if !duplicateAllowed(ctx, w, authorize) {
			return
		}
		if errors.Is(err, unix.EBUSY) {
			jsonResponse(w, 429, map[string]any{"error": map[string]string{"code": "INSIGHTS_BUSY", "message": "Folder check already in progress"}})
			return
		}
		if err != nil {
			failure(w, err)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write(payload)
	}
}

func (s *Service) findDuplicates(ctx context.Context, name string, hidden bool, group duplicateGrouping, reopen memberOpener) (duplicateResult, error) {
	result := duplicateResult{Path: name, Hidden: hidden}
	if ValidatePath(name, false) != nil || !hidden && strings.Contains("/"+name, "/.") {
		return result, ErrPath
	}
	select {
	case s.usageSlot <- struct{}{}:
	default:
		return result, unix.EBUSY
	}
	// The slot is held until the worker exits even if a filesystem call stalls.
	done := make(chan duplicateResult, 1)
	go func() {
		scan := usageScan{svc: s, hidden: hidden, left: usageEntries, maxFiles: duplicateFiles, singleLinkOnly: true, pathBudget: duplicatePaths}
		totals, reason := scan.duplicateReview(ctx, name, group, reopen)
		<-s.usageSlot
		done <- duplicateResult{Path: name, Hidden: hidden, Complete: reason == "", Reason: reason, Totals: totals}
	}()
	select {
	case <-ctx.Done():
		return result, ctx.Err()
	case out := <-done:
		if ctx.Err() != nil {
			return result, ctx.Err()
		}
		return out, nil
	}
}

func (scan *usageScan) duplicateReview(ctx context.Context, name string, group duplicateGrouping, reopen memberOpener) (*duplicateTotals, string) {
	if ctx.Err() != nil {
		return nil, "timeout"
	}
	dir, err := scan.svc.open(name, unix.O_RDONLY|unix.O_DIRECTORY, 0)
	if err != nil {
		return nil, "unavailable"
	}
	reason := scan.walk(ctx, dir, name, 0)
	dir.Close()
	if reason != "" {
		return nil, reason
	}
	sizes := make(map[int64]int)
	for _, item := range scan.stamps {
		if strings.ContainsFunc(item.name, unicode.IsControl) {
			return nil, "unsupported"
		}
		if item.directory {
			continue
		}
		sizes[item.size]++
	}
	left := int64(duplicateReadBytes)
	for _, item := range scan.stamps {
		if item.directory || sizes[item.size] < 2 {
			continue
		}
		if item.size > left {
			return nil, "limit"
		}
		left -= item.size
	}
	if reason := scan.recheck(ctx); reason != "" {
		return nil, reason
	}
	candidates := make([]duplicateCandidate, 0, scan.Files)
	for _, item := range scan.stamps {
		if item.directory || sizes[item.size] < 2 {
			continue
		}
		if ctx.Err() != nil {
			return nil, "timeout"
		}
		hash := sha256.New()
		err := scan.svc.copyMember(ctx, item, hash, func(ctx context.Context, probe *os.File) (*os.File, error) {
			if !singleRegular(probe) {
				return nil, errUnsafe
			}
			return reopen(ctx, probe)
		})
		if err != nil {
			return nil, "changed"
		}
		candidates = append(candidates, duplicateCandidate{item.name, item.size, [sha256.Size]byte(hash.Sum(nil))})
	}
	groups, err := group(ctx, slices.Clone(candidates))
	if err != nil || len(groups) > duplicateGroups {
		return nil, "limit"
	}
	totals := &duplicateTotals{Files: scan.Files, Groups: []duplicateGroup{}}
	seen := make([]bool, len(candidates))
	for _, indices := range groups {
		if len(indices) < 2 || len(indices) > len(candidates) {
			return nil, "unsupported"
		}
		var first duplicateCandidate
		var paths []string
		for j, i := range indices {
			if i < 0 || i >= len(candidates) || seen[i] {
				return nil, "unsupported"
			}
			seen[i] = true
			c := candidates[i]
			if j == 0 {
				first = c
			} else if first.size != c.size || first.digest != c.digest {
				return nil, "unsupported"
			}
			paths = append(paths, c.path)
		}
		totals.Groups = append(totals.Groups, duplicateGroup{first.size, paths})
		totals.DuplicateBytes += first.size * int64(len(paths)-1)
	}
	if reason := scan.recheck(ctx); reason != "" {
		return nil, reason
	}
	return totals, ""
}

func singleRegular(f *os.File) bool {
	var st unix.Stat_t
	return unix.Fstat(int(f.Fd()), &st) == nil && st.Mode&unix.S_IFMT == unix.S_IFREG && st.Nlink == 1
}

func duplicateAllowed(ctx context.Context, w http.ResponseWriter, authorize duplicateAuthority) bool {
	allowed := ctx.Err() == nil && authorize(ctx)
	if ctx.Err() != nil {
		duplicateInterrupted(w, ctx.Err())
		return false
	}
	if !allowed {
		failure(w, os.ErrPermission)
	}
	return allowed
}
func duplicateInterrupted(w http.ResponseWriter, err error) {
	status, code := 408, "OPERATION_CANCELLED"
	if errors.Is(err, context.DeadlineExceeded) {
		status, code = 504, "OPERATION_TIMEOUT"
	}
	jsonResponse(w, status, map[string]any{"error": map[string]string{"code": code, "message": "Folder check interrupted"}})
}
