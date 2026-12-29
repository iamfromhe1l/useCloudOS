package files

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/url"
	"os"
	"sort"
	"strings"
	"time"

	"golang.org/x/sys/unix"
)

const (
	usageEntries  = 10000
	usageDepth    = 32
	usageMaxBytes = 1<<53 - 1 // exact in JSON consumers
)

type usageChild struct {
	Name  string `json:"name"`
	Bytes int64  `json:"bytes"`
}
type usageTotals struct {
	Bytes   int64        `json:"bytes"`
	Files   int          `json:"files"`
	Folders int          `json:"folders"`
	Largest []usageChild `json:"largest"`
}
type usageResult struct {
	Path     string       `json:"path"`
	Hidden   bool         `json:"hidden"`
	Complete bool         `json:"complete"`
	Reason   string       `json:"reason,omitempty"`
	Totals   *usageTotals `json:"totals,omitempty"`
}

func (s *Service) folderUsage(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet || len(r.URL.RawQuery) > 3*4096+32 {
		failure(w, ErrPath)
		return
	}
	q, err := url.ParseQuery(r.URL.RawQuery)
	name := q.Get("path")
	hidden := q.Get("hidden") == "1"
	if err != nil || len(q["path"]) != 1 || len(q["hidden"]) > 1 ||
		len(q) != 1+len(q["hidden"]) || (q.Has("hidden") && !hidden && q.Get("hidden") != "0") ||
		ValidatePath(name, false) != nil || (!hidden && strings.Contains("/"+name, "/.")) {
		failure(w, ErrPath)
		return
	}
	result, err := s.measureFolder(r.Context(), name, hidden)
	if errors.Is(err, unix.EBUSY) {
		jsonResponse(w, 429, map[string]any{"error": map[string]string{"code": "USAGE_BUSY", "message": "Try again when the current operation finishes"}})
		return
	}
	if err != nil {
		failure(w, err)
		return
	}
	jsonResponse(w, 200, result)
}

func (s *Service) measureFolder(parent context.Context, name string, hidden bool) (usageResult, error) {
	result := usageResult{Path: name, Hidden: hidden}
	select {
	case s.usageSlot <- struct{}{}:
		defer func() { <-s.usageSlot }()
	default:
		return result, unix.EBUSY
	}
	if !s.mu.TryRLock() {
		return result, unix.EBUSY
	}
	defer s.mu.RUnlock()
	ctx, cancel := context.WithTimeout(parent, 3*time.Second)
	defer cancel()

	scan := usageScan{svc: s, hidden: hidden, left: usageEntries, pathBudget: 2 << 20}
	scan.Largest = []usageChild{}
	if ctx.Err() == nil {
		dir, err := s.open(name, unix.O_RDONLY|unix.O_DIRECTORY, 0)
		if err != nil {
			if errors.Is(err, unix.ENOTDIR) {
				err = unix.EINVAL
			}
			return result, err
		}
		result.Reason = scan.walk(ctx, dir, name, 0)
		dir.Close()
		if result.Reason == "" {
			result.Reason = scan.recheck(ctx)
		}
	}
	if parent.Err() != nil {
		return result, parent.Err()
	}
	if ctx.Err() != nil {
		result.Reason = "timeout"
	}
	if result.Reason == "" {
		result.Complete = true
		result.Totals = &scan.usageTotals
	}
	return result, nil
}

type usageScan struct {
	svc              *Service
	hidden           bool
	left, pathBudget int
	maxFiles         int // zero preserves the ordinary usage and archive entry budget
	singleLinkOnly   bool
	stamps           []usageStamp
	usageTotals
}
type usageStamp struct {
	name              string
	dev, ino          uint64
	size              int64
	changed, modified unix.Timespec
	directory         bool
}

func stamp(f *os.File, name string) (usageStamp, error) {
	var st unix.Stat_t
	err := unix.Fstat(int(f.Fd()), &st)
	return usageStamp{name, st.Dev, st.Ino, st.Size, st.Ctim, st.Mtim, st.Mode&unix.S_IFMT == unix.S_IFDIR}, err
}

// Reopen from Shared, including directories, to detect replacements and
// in-place edits. A completed observation is still not an atomic snapshot.
func (s *usageScan) recheck(ctx context.Context) string {
	for i := len(s.stamps) - 1; i >= 0; i-- {
		if ctx.Err() != nil {
			return "timeout"
		}
		before := s.stamps[i]
		f, err := s.svc.open(before.name, unix.O_PATH, 0)
		if err != nil {
			return "changed"
		}
		after, err := stamp(f, before.name)
		valid := !s.singleLinkOnly || before.directory || singleRegular(f)
		f.Close()
		if err != nil || !valid || before != after {
			return "changed"
		}
	}
	return ""
}

func (s *usageScan) walk(ctx context.Context, dir *os.File, name string, depth int) string {
	before, err := stamp(dir, name)
	if err != nil {
		return "unavailable"
	}
	s.stamps = append(s.stamps, before)
	for {
		if ctx.Err() != nil {
			return "timeout"
		}
		names, err := dir.Readdirnames(64)
		for _, base := range names {
			if ctx.Err() != nil {
				return "timeout"
			}
			if s.left == 0 {
				return "limit"
			}
			s.left--
			if strings.HasPrefix(base, ".upload-") || (!s.hidden && strings.HasPrefix(base, ".")) {
				continue
			}
			child := name + "/" + base
			s.pathBudget -= len(child)
			if s.pathBudget < 0 {
				return "limit"
			}
			if reason := s.visit(ctx, child, base, depth); reason != "" {
				return reason
			}
		}
		if err == io.EOF {
			return ""
		}
		if err != nil {
			return "unavailable"
		}
	}
}

func (s *usageScan) visit(ctx context.Context, name, base string, depth int) string {
	// O_PATH never opens file contents, FIFOs or devices for reading.
	f, err := s.svc.open(name, unix.O_PATH, 0)
	if err != nil {
		return "unavailable"
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil {
		return "unavailable"
	}
	if info.Mode().IsRegular() {
		if s.maxFiles > 0 && s.Files >= s.maxFiles {
			return "limit"
		}
		if s.singleLinkOnly && !singleRegular(f) {
			return "unsupported"
		}
		item, err := stamp(f, name)
		if err != nil {
			return "unavailable"
		}
		if item.size < 0 || item.size > usageMaxBytes-s.Bytes {
			return "limit"
		}
		s.stamps = append(s.stamps, item)
		s.Files++ // Each directory entry counts, including hard links.
		s.Bytes += item.size
		return ""
	}
	if !info.IsDir() {
		return "unsupported"
	}
	if depth >= usageDepth {
		return "limit"
	}
	dir, err := s.svc.open(name, unix.O_RDONLY|unix.O_DIRECTORY, 0)
	if err != nil {
		return "unavailable"
	}
	defer dir.Close()
	actual, err := dir.Stat()
	if err != nil || !os.SameFile(info, actual) {
		return "changed"
	}
	s.Folders++
	start := s.Bytes
	if reason := s.walk(ctx, dir, name, depth+1); reason != "" {
		return reason
	}
	if depth == 0 {
		s.Largest = append(s.Largest, usageChild{base, s.Bytes - start})
		sort.Slice(s.Largest, func(i, j int) bool {
			a, b := s.Largest[i], s.Largest[j]
			if a.Bytes == b.Bytes {
				return a.Name < b.Name
			}
			return a.Bytes > b.Bytes
		})
		if len(s.Largest) > 5 {
			s.Largest = s.Largest[:5]
		}
	}
	return ""
}
