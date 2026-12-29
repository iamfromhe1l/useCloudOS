package files

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"
	"unicode"

	"golang.org/x/sys/unix"
	d "usecloudos/apps/files/internal/duplicateinsights"
)

const duplicateResponseBytes = 256 << 10
const duplicateInternal = "/_internal/duplicate-insights"

type duplicateTotals struct {
	Files          int       `json:"files"`
	DuplicateBytes int64     `json:"duplicateBytes"`
	Groups         []d.Group `json:"groups"`
}
type duplicateResult struct {
	Path     string           `json:"path"`
	Hidden   bool             `json:"hidden"`
	Complete bool             `json:"complete"`
	Reason   string           `json:"reason,omitempty"`
	Totals   *duplicateTotals `json:"totals,omitempty"`
}

// Private socket route only. The dedicated Core handler must buffer and
// reauthorize the result. A legacy Core forwards the public path unchanged.
func (s *Service) duplicateInsights(w http.ResponseWriter, r *http.Request) {
	user := r.Header.Values("X-Usecloud-User")
	grants := r.Header.Values("X-Usecloud-Permissions")
	if len(user) != 1 || strings.TrimSpace(user[0]) == "" || strings.ContainsAny(user[0], ",\r\n") || len(grants) != 1 || grants[0] != "storage.shared.read" || len(r.Header.Values("X-Usecloud-Family-Identity")) != 0 {
		failure(w, os.ErrPermission)
		return
	}
	if r.Method != "GET" || r.URL.EscapedPath() != duplicateInternal || len(r.URL.RawQuery) > 3*4096+32 || r.ContentLength != 0 || len(r.TransferEncoding) != 0 || len(r.Trailer) != 0 {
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
	result, err := s.findDuplicates(ctx, name, hidden, reopenPinned)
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

func (s *Service) findDuplicates(ctx context.Context, name string, hidden bool, reopen memberOpener) (duplicateResult, error) {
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
		scan := usageScan{svc: s, hidden: hidden, left: usageEntries, maxFiles: d.MaxFiles, singleLinkOnly: true, pathBudget: d.MaxPathBytes}
		totals, reason := scan.duplicateReview(ctx, name, reopen)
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

func (scan *usageScan) duplicateReview(ctx context.Context, name string, reopen memberOpener) (*duplicateTotals, string) {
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
	files := make([]d.File, 0, scan.Files)
	stamps := make(map[string]usageStamp, scan.Files)
	for _, item := range scan.stamps {
		if strings.ContainsFunc(item.name, unicode.IsControl) {
			return nil, "unsupported"
		}
		if item.directory {
			continue
		}
		rel, ok := strings.CutPrefix(item.name, name+"/")
		if !ok {
			return nil, "unsupported"
		}
		// singleLinkOnly verifies Nlink==1 during the walk and both rechecks.
		files = append(files, d.File{Path: rel, Dev: item.dev, Ino: item.ino, Nlink: 1, Size: item.size})
		stamps[rel] = item
	}
	plan, err := d.Plan(files)
	if plan.Limited || errors.Is(err, d.ErrLimit) {
		return nil, "limit"
	}
	if err != nil {
		return nil, "changed"
	}
	if reason := scan.recheck(ctx); reason != "" {
		return nil, reason
	}
	observations := make([]d.Observation, 0, len(plan.Candidates))
	left := int64(d.MaxHashBytes)
	for _, file := range plan.Candidates {
		if ctx.Err() != nil {
			return nil, "timeout"
		}
		item := stamps[file.Path]
		// Reserve the entire read. copyMember limits actual I/O to this exact
		// length and verifies the pinned descriptor before and after reading.
		if item.size != file.Size || file.Size <= 0 || file.Size > left {
			return nil, "limit"
		}
		left -= file.Size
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
		observations = append(observations, d.Observation{File: file, Stable: true, SHA256: [sha256.Size]byte(hash.Sum(nil))})
	}
	result, err := d.Compare(files, observations, true)
	if err != nil {
		return nil, "changed"
	}
	if !result.Complete || result.RepeatedBytes == nil {
		return nil, "limit"
	}
	for _, group := range result.Groups {
		for i, rel := range group.Paths {
			group.Paths[i] = stamps[rel].name
		}
	}
	if reason := scan.recheck(ctx); reason != "" {
		return nil, reason
	}
	return &duplicateTotals{Files: scan.Files, DuplicateBytes: *result.RepeatedBytes, Groups: result.Groups}, ""
}

func singleRegular(f *os.File) bool {
	var st unix.Stat_t
	return unix.Fstat(int(f.Fd()), &st) == nil && st.Mode&unix.S_IFMT == unix.S_IFREG && st.Nlink == 1
}

func duplicateInterrupted(w http.ResponseWriter, err error) {
	status, code := 408, "OPERATION_CANCELLED"
	if errors.Is(err, context.DeadlineExceeded) {
		status, code = 504, "OPERATION_TIMEOUT"
	}
	jsonResponse(w, status, map[string]any{"error": map[string]string{"code": code, "message": "Folder check interrupted"}})
}
