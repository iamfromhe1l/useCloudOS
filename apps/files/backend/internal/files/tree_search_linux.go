package files

import (
	"context"
	"encoding/json"
	"net/http"
	"net/url"
	"os"
	"path"
	"sort"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"golang.org/x/sys/unix"
)

const treeInternal = "/_internal/tree-search"

type treeHit struct {
	Path string `json:"path"`
	Kind string `json:"kind"`
	Size int64  `json:"size"`
}
type treeReport struct {
	Root   string    `json:"root"`
	Query  string    `json:"query"`
	Reason string    `json:"reason"`
	Hits   []treeHit `json:"hits"`
}

func (s *Service) treeSearch(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if !sharedCheckAllowed(r) {
		failure(w, os.ErrPermission)
		return
	}
	q, err := url.ParseQuery(r.URL.RawQuery)
	name, term := q.Get("path"), q.Get("q")
	if !validCheckEnvelope(r, treeInternal, 13000) || len(r.Header.Values("Expect")) != 0 || err != nil ||
		len(q) != 4 || q.Get("hidden") != "0" || q.Get("limit") != "100" || ValidatePath(name, false) != nil ||
		strings.Contains("/"+name, "/.") || strings.ContainsFunc(name, unicode.IsControl) ||
		!utf8.ValidString(term) || len(term) > 100 || strings.TrimSpace(term) == "" ||
		strings.ContainsAny(term, "/\\") || strings.ContainsFunc(term, unicode.IsControl) ||
		strings.ContainsFunc(term+name, func(r rune) bool { return unicode.Is(unicode.Cf, r) }) {
		failure(w, ErrPath)
		return
	}
	select {
	case s.usageSlot <- struct{}{}:
		defer func() { <-s.usageSlot }()
	default:
		http.Error(w, "Busy", 429)
		return
	}
	if !s.mu.TryRLock() {
		http.Error(w, "Busy", 429)
		return
	}
	defer s.mu.RUnlock()
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	report := treeReport{name, term, "unavailable", []treeHit{}}
	dir, err := s.open(name, unix.O_RDONLY|unix.O_DIRECTORY, 0)
	if err == nil {
		defer dir.Close()
		// Share the bounded O_PATH metadata walk and the final identity recheck.
		// Never publish a prefix from a changed, unsupported or incomplete tree.
		scan := usageScan{svc: s, left: usageEntries, pathBudget: 2 << 20}
		report.Reason = scan.walk(ctx, dir, name, 0)
		if report.Reason == "" {
			report.Reason = scan.recheck(ctx)
		}
		if report.Reason == "" {
			needle := strings.ToLower(term)
			budget := 32 << 10
			for _, item := range scan.stamps[1:] {
				if ValidatePath(item.name, false) != nil || strings.ContainsFunc(item.name, unicode.IsControl) ||
					strings.ContainsFunc(item.name, func(r rune) bool { return unicode.Is(unicode.Cf, r) }) {
					report.Reason = "unsupported"
					break
				}
				if !strings.Contains(strings.ToLower(path.Base(item.name)), needle) {
					continue
				}
				budget -= len(item.name)
				if len(report.Hits) >= 100 || budget < 0 {
					report.Reason = "limit"
					break
				}
				hit := treeHit{item.name, "file", item.size}
				if item.directory {
					hit.Kind = "directory"
					hit.Size = 0
				}
				report.Hits = append(report.Hits, hit)
			}
		}
	}
	if ctx.Err() != nil {
		duplicateInterrupted(w, ctx.Err())
		return
	}
	if report.Reason != "" {
		report.Hits = []treeHit{}
	}
	sort.Slice(report.Hits, func(i, j int) bool { return report.Hits[i].Path < report.Hits[j].Path })
	body, _ := json.Marshal(report)
	w.Header().Set("Content-Type", "application/json")
	_, _ = w.Write(body)
}
