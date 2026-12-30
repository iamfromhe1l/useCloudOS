package files

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"net/http"
	"net/url"
	"os"
	"sort"
	"strings"
	"time"
	"unicode"

	"golang.org/x/sys/unix"
	d "usecloudos/apps/files/internal/duplicateinsights"
)

const compareInternal = "/_internal/folder-compare"

type compareQuery struct {
	Left   string `json:"left"`
	Right  string `json:"right"`
	Hidden bool   `json:"hidden"`
	Mode   string `json:"mode"`
}
type compareSummary struct {
	OnlyLeft       int `json:"onlyLeft"`
	OnlyRight      int `json:"onlyRight"`
	SizeChanged    int `json:"sizeChanged"`
	ContentChanged int `json:"contentChanged"`
	TypeChanged    int `json:"typeChanged"`
	SameContent    int `json:"sameContent"`
	SameSize       int `json:"sameSize"`
	SameDirectory  int `json:"sameDirectory"`
}
type folderDifference struct {
	Path      string `json:"path"`
	Status    string `json:"status"`
	LeftKind  string `json:"leftKind,omitempty"`
	LeftSize  *int64 `json:"leftSize,omitempty"`
	RightKind string `json:"rightKind,omitempty"`
	RightSize *int64 `json:"rightSize,omitempty"`
}
type comparison struct {
	compareQuery
	Complete    bool                `json:"complete"`
	Summary     *compareSummary     `json:"summary,omitempty"`
	Differences *[]folderDifference `json:"differences,omitempty"`
	Reason      string              `json:"reason,omitempty"`
}

func validCheckEnvelope(r *http.Request, route string, maxBytes int) bool {
	raw := r.URL.RawQuery
	if r.Method != "GET" || r.URL.EscapedPath() != route || len(raw) > maxBytes || strings.Count(raw, "&") != 3 || r.ContentLength != 0 || len(r.TransferEncoding) != 0 || len(r.Trailer) != 0 {
		return false
	}
	for k := range r.Header {
		k = strings.ToLower(k)
		if strings.HasPrefix(k, "if-") || k == "range" || k == "upgrade" || k == "trailer" || k == "transfer-encoding" {
			return false
		}
	}
	for _, pair := range strings.Split(raw, "&") {
		key, _, ok := strings.Cut(pair, "=")
		if !ok || strings.Contains(key, "%") {
			return false
		}
	}
	return true
}
func parseComparison(r *http.Request) (compareQuery, bool) {
	if !validCheckEnvelope(r, compareInternal, 6*4096+128) {
		return compareQuery{}, false
	}
	raw := r.URL.RawQuery
	q, err := url.ParseQuery(raw)
	in := compareQuery{q.Get("left"), q.Get("right"), q.Get("hidden") == "1", q.Get("mode")}
	if err != nil || len(q) != 4 || (!in.Hidden && q.Get("hidden") != "0") || (in.Mode != "metadata" && in.Mode != "content") {
		return compareQuery{}, false
	}
	for _, root := range []string{in.Left, in.Right} {
		if ValidatePath(root, false) != nil || strings.ContainsFunc(root, unicode.IsControl) || (!in.Hidden && strings.Contains("/"+root, "/.")) {
			return compareQuery{}, false
		}
	}
	return in, in.Left != in.Right && !strings.HasPrefix(in.Left, in.Right+"/") && !strings.HasPrefix(in.Right, in.Left+"/")
}

// Only the dedicated Core gateway rewrites to this private socket path.
func (s *Service) folderCompare(w http.ResponseWriter, r *http.Request) {
	if !sharedCheckAllowed(r) {
		failure(w, os.ErrPermission)
		return
	}
	q, ok := parseComparison(r)
	if !ok {
		failure(w, ErrPath)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	payload, busy := s.compareFolders(ctx, q, reopenPinned)
	if ctx.Err() != nil {
		duplicateInterrupted(w, ctx.Err())
		return
	}
	if busy {
		jsonResponse(w, 429, map[string]any{"error": map[string]string{"code": "COMPARE_BUSY", "message": "Folder check already in progress"}})
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_, _ = w.Write(payload)
}

func (s *Service) compareFolders(ctx context.Context, q compareQuery, reopen memberOpener) (payload []byte, busy bool) {
	select {
	case s.usageSlot <- struct{}{}:
	default:
		return nil, true
	}
	done := make(chan []byte, 1)
	go func() {
		// Keep the shared slot through the last syscall even if the caller leaves.
		result := s.reviewTrees(ctx, q, reopen)
		body, err := json.Marshal(result)
		if err != nil || len(body) > 256<<10 {
			body, _ = json.Marshal(comparison{compareQuery: q, Reason: "limit"})
		}
		<-s.usageSlot
		done <- body
	}()
	select {
	case <-ctx.Done():
		return nil, false
	case data := <-done:
		return data, false
	}
}

type comparePair struct{ left, right usageStamp }

func (s *Service) reviewTrees(ctx context.Context, q compareQuery, reopen memberOpener) comparison {
	incomplete := func(reason string) comparison {
		// The HTTP handler maps cancellation/deadline separately.
		if reason == "timeout" {
			reason = "unavailable"
		}
		return comparison{compareQuery: q, Reason: reason}
	}
	scan := usageScan{svc: s, hidden: q.Hidden, left: usageEntries, maxFiles: d.MaxFiles, singleLinkOnly: true, pathBudget: d.MaxPathBytes}
	pairs := make(map[string]comparePair)
	seen := make(map[[2]uint64]bool)
	// Pin both selections before walking either. Detect a replacement of the
	// second root during the first walk even if the replacement is stable.
	roots := [2]string{q.Left, q.Right}
	var dirs [2]*os.File
	var initial [2]usageStamp
	for i, root := range roots {
		if ctx.Err() != nil {
			return incomplete("unavailable")
		}
		dir, err := s.open(root, unix.O_RDONLY|unix.O_DIRECTORY, 0)
		if err != nil {
			return incomplete("unavailable")
		}
		defer dir.Close()
		dirs[i] = dir
		initial[i], err = stamp(dir, root)
		if err != nil {
			return incomplete("unavailable")
		}
	}
	if initial[0].dev == initial[1].dev && initial[0].ino == initial[1].ino {
		return incomplete("unsupported")
	}
	for i, root := range roots {
		start := len(scan.stamps)
		reason := scan.walk(ctx, dirs[i], root, 0)
		if reason != "" {
			return incomplete(reason)
		}
		if scan.stamps[start] != initial[i] {
			return incomplete("changed")
		}
		for _, st := range scan.stamps[start:] {
			id := [2]uint64{st.dev, st.ino}
			if seen[id] || strings.ContainsFunc(st.name, unicode.IsControl) {
				return incomplete("unsupported")
			}
			seen[id] = true
			if st.name == root {
				continue
			}
			name, ok := strings.CutPrefix(st.name, root+"/")
			if !ok {
				return incomplete("unsupported")
			}
			pair := pairs[name]
			if st.directory {
				st.size = 0 // Keep original directory stamps for revalidation.
			}
			if root == q.Left {
				pair.left = st
			} else {
				pair.right = st
			}
			pairs[name] = pair
		}
	}
	if reason := scan.recheck(ctx); reason != "" {
		return incomplete(reason)
	}
	paths := make([]string, 0, len(pairs))
	for path := range pairs {
		paths = append(paths, path)
	}
	sort.Strings(paths)
	rows := []folderDifference{}
	var totals compareSummary
	remaining := int64(d.MaxHashBytes)
	names := 64 << 10
	for _, path := range paths {
		if ctx.Err() != nil {
			return incomplete("unavailable")
		}
		row, reason := s.comparePair(ctx, pairs[path], q.Mode, &remaining, &totals, reopen)
		if reason != "" {
			return incomplete(reason)
		}
		if row.Status == "" {
			continue
		}
		names -= len(path)
		if names < 0 || len(rows) >= 256 {
			return incomplete("limit")
		}
		row.Path = path
		rows = append(rows, row)
	}
	if reason := scan.recheck(ctx); reason != "" {
		return incomplete(reason)
	}
	return comparison{compareQuery: q, Complete: true, Summary: &totals, Differences: &rows}
}

func comparisonKind(st usageStamp) string {
	if st.directory {
		return "directory"
	}
	return "file"
}

func (s *Service) comparePair(ctx context.Context, p comparePair, mode string, remaining *int64, t *compareSummary, reopen memberOpener) (folderDifference, string) {
	a, b := p.left, p.right
	var row folderDifference
	switch {
	case b.name == "":
		t.OnlyLeft++
		row.Status, row.LeftKind, row.LeftSize = "onlyLeft", comparisonKind(a), &a.size
	case a.name == "":
		t.OnlyRight++
		row.Status, row.RightKind, row.RightSize = "onlyRight", comparisonKind(b), &b.size
	case a.directory != b.directory:
		t.TypeChanged++
		row = folderDifference{Status: "typeChanged", LeftKind: comparisonKind(a), LeftSize: &a.size, RightKind: comparisonKind(b), RightSize: &b.size}
	case a.directory:
		t.SameDirectory++
	case a.size != b.size:
		t.SizeChanged++
		row.Status, row.LeftSize, row.RightSize = "sizeChanged", &a.size, &b.size
	case mode == "metadata":
		t.SameSize++
	case a.size == 0:
		t.SameContent++
	default:
		if a.size > *remaining/2 {
			return row, "limit"
		}
		*remaining -= 2 * a.size
		var sums [2][sha256.Size]byte
		for i, item := range []usageStamp{a, b} {
			if ctx.Err() != nil {
				return row, "unavailable"
			}
			h := sha256.New()
			err := s.copyMember(ctx, item, h, func(ctx context.Context, probe *os.File) (*os.File, error) {
				if !singleRegular(probe) {
					return nil, errUnsafe
				}
				return reopen(ctx, probe)
			})
			if err != nil {
				return row, "changed"
			}
			copy(sums[i][:], h.Sum(nil))
		}
		if sums[0] == sums[1] {
			t.SameContent++
		} else {
			t.ContentChanged++
			row.Status, row.LeftSize, row.RightSize = "contentChanged", &a.size, &b.size
		}
	}
	return row, ""
}

func sharedCheckAllowed(r *http.Request) bool {
	user := r.Header.Values("X-Usecloud-User")
	grants := r.Header.Values("X-Usecloud-Permissions")
	return len(user) == 1 && strings.TrimSpace(user[0]) != "" && !strings.ContainsAny(user[0], ",\r\n") &&
		len(grants) == 1 && grants[0] == "storage.shared.read" && len(r.Header.Values("X-Usecloud-Family-Identity")) == 0
}
