//go:build linux

package recoveryreview

import (
	"context"
	"crypto/sha256"
	"io"
	"os"
	"runtime"
	"slices"
	"strings"

	"golang.org/x/sys/unix"
	g "usecloudos/backend/internal/manifest/groupcandidate"
)

const (
	maxEntries = 256
	maxPath    = 512
	maxDepth   = 8
	maxFile    = 8 << 20
	maxTotal   = 32 << 20
)

type node struct {
	dev uint64
	ino uint64
}
type entry struct {
	dir  bool
	size int64
	sum  [32]byte
}
type inventory struct {
	nodes   map[node]bool
	entries map[string]entry
	files   int
	bytes   int64
}

type walker struct {
	inventory
	forbidden map[node]bool
	buf       []byte
}

// Read at most one more name than the remaining budget. No unbounded WalkDir.
func names(dir *os.File, limit int) ([]string, bool) {
	list, err := dir.Readdirnames(limit + 1)
	return list, len(list) <= limit && (err == nil || err == io.EOF)
}

func scan(ctx context.Context, scratch *os.File, name string, areas []g.ServiceArea, forbidden map[node]bool, current func(context.Context) bool) (inventory, bool) {
	w := walker{inventory: inventory{nodes: make(map[node]bool), entries: make(map[string]entry)}, forbidden: forbidden, buf: make([]byte, 32<<10)}
	root, st, ok := w.open(scratch, name)
	if !ok {
		return inventory{}, false
	}
	defer root.Close()
	if st.Mode&unix.S_IFMT != unix.S_IFDIR {
		return inventory{}, false
	}
	list, ok := names(root, len(areas))
	if !ok || len(list) != len(areas) {
		return inventory{}, false
	}
	for _, area := range areas {
		before := w.files
		id := areaName(area)
		if !slices.Contains(list, id) || !current(ctx) || !w.visit(ctx, root, id, id, 0) || w.files == before {
			return inventory{}, false
		}
	}
	return w.inventory, stable(root, st)
}

// Resolve a single literal component relative to a pinned directory. No
// fallback for kernels lacking openat2. Reject hard links and special files.
func (w *walker) open(parent *os.File, name string) (*os.File, unix.Stat_t, bool) {
	var st unix.Stat_t
	if name == "" || name == "." || name == ".." || strings.ContainsAny(name, "/\\\x00") {
		return nil, st, false
	}
	defer runtime.KeepAlive(parent)
	dir := int(parent.Fd())
	if unix.Fstatat(dir, name, &st, unix.AT_SYMLINK_NOFOLLOW) != nil {
		return nil, st, false
	}
	flags := unix.O_RDONLY | unix.O_CLOEXEC | unix.O_NOFOLLOW | unix.O_NONBLOCK | unix.O_NOCTTY
	switch st.Mode & unix.S_IFMT {
	case unix.S_IFDIR:
		flags |= unix.O_DIRECTORY
	case unix.S_IFREG:
		if st.Nlink != 1 || st.Size < 0 || st.Size > maxFile {
			return nil, st, false
		}
	default:
		return nil, st, false
	}
	key := node{uint64(st.Dev), uint64(st.Ino)}
	if w.nodes[key] || w.forbidden[key] {
		return nil, st, false
	}
	fd, err := unix.Openat2(dir, name, &unix.OpenHow{Flags: uint64(flags), Resolve: unix.RESOLVE_BENEATH | unix.RESOLVE_NO_SYMLINKS | unix.RESOLVE_NO_XDEV})
	if err != nil {
		return nil, st, false
	}
	f := os.NewFile(uintptr(fd), "fixture")
	if !stable(f, st) {
		f.Close()
		return nil, st, false
	}
	w.nodes[key] = true
	return f, st, true
}

func stable(f *os.File, before unix.Stat_t) bool {
	defer runtime.KeepAlive(f)
	var after unix.Stat_t
	return unix.Fstat(int(f.Fd()), &after) == nil &&
		before.Dev == after.Dev &&
		before.Ino == after.Ino &&
		before.Mode == after.Mode &&
		before.Size == after.Size &&
		before.Nlink == after.Nlink &&
		before.Ctim == after.Ctim &&
		before.Mtim == after.Mtim
}

func (w *walker) visit(ctx context.Context, parent *os.File, name, path string, depth int) bool {
	if ctx.Err() != nil || depth > maxDepth || len(path) > maxPath || len(w.entries) >= maxEntries {
		return false
	}
	f, st, ok := w.open(parent, name)
	if !ok {
		return false
	}
	defer f.Close()
	if st.Mode&unix.S_IFMT == unix.S_IFDIR {
		w.entries[path] = entry{dir: true}
		children, ok := names(f, maxEntries-len(w.entries))
		if !ok {
			return false
		}
		for _, child := range children {
			if !w.visit(ctx, f, child, path+"/"+child, depth+1) {
				return false
			}
		}
	} else {
		if depth == 0 || st.Size > maxTotal-w.bytes {
			return false
		}
		h := sha256.New()
		for remaining := st.Size; remaining > 0; {
			if ctx.Err() != nil {
				return false
			}
			n, err := io.ReadFull(f, w.buf[:min(int64(len(w.buf)), remaining)])
			if err != nil {
				return false
			}
			h.Write(w.buf[:n])
			remaining -= int64(n)
		}
		w.entries[path] = entry{size: st.Size, sum: [32]byte(h.Sum(nil))}
		w.files++
		w.bytes += st.Size
	}
	return stable(f, st)
}
