package platform

import (
	"context"
	"golang.org/x/sys/unix"
	"io"
	"maps"
	"os"
	"usecloudos/backend/internal/apppackage"
	"usecloudos/backend/internal/manifest"
)

type walkBudget struct{ entries, paths int }
type packageTree struct {
	budget *walkBudget
	stamps map[string]unix.Stat_t
	total  int64
}

func packageOpen(base int, name string, flags uint64) (int, error) {
	return unix.Openat2(base, name, &unix.OpenHow{Flags: flags | unix.O_CLOEXEC, Resolve: unix.RESOLVE_NO_SYMLINKS | unix.RESOLVE_BENEATH | unix.RESOLVE_NO_XDEV})
}

// Open directories only for enumeration. File descriptors for all other
// nodes are metadata-only. Shared links, mounts and special files invalidate
// the entire version, even if a prefix was successfully counted.
func (w *packageTree) walk(ctx context.Context, base int, name, prefix string, depth int) bool {
	if ctx.Err() != nil || depth > 32 || w.budget.entries <= 0 || w.budget.paths < len(prefix) {
		return false
	}
	w.budget.entries--
	w.budget.paths -= len(prefix)
	fd, e := packageOpen(base, name, unix.O_PATH)
	if e != nil {
		return false
	}
	defer unix.Close(fd)
	var st unix.Stat_t
	if unix.Fstat(fd, &st) != nil {
		return false
	}
	st.Atim = unix.Timespec{}
	w.stamps[prefix] = st
	switch st.Mode & unix.S_IFMT {
	case unix.S_IFREG:
		if depth == 0 || st.Nlink != 1 || st.Size < 0 || st.Size > apppackage.MaxExpandedBytes-w.total {
			return false
		}
		w.total += st.Size
		return true
	case unix.S_IFDIR:
		d, e := packageOpen(fd, ".", unix.O_DIRECTORY|unix.O_RDONLY|unix.O_NOATIME)
		if e != nil {
			return false
		}
		dir := os.NewFile(uintptr(d), "package")
		defer dir.Close()
		for {
			names, e := dir.Readdirnames(32)
			if e == io.EOF {
				break
			}
			if e != nil || ctx.Err() != nil {
				return false
			}
			for _, child := range names {
				if !manifest.SafePath(child) || !w.walk(ctx, fd, child, prefix+"/"+child, depth+1) {
					return false
				}
			}
		}
		var end unix.Stat_t
		return unix.Fstat(fd, &end) == nil && end.Ctim == st.Ctim && end.Mtim == st.Mtim
	default:
		return false
	}
}

func currentPackage(ctx context.Context, root string, item packageRow, budget *walkBudget) *packageTree {
	if len(item.Version) > packageVersionBytes {
		return nil
	}
	fd, e := unix.Openat2(unix.AT_FDCWD, root, &unix.OpenHow{Flags: unix.O_PATH | unix.O_DIRECTORY | unix.O_CLOEXEC, Resolve: unix.RESOLVE_NO_SYMLINKS})
	if e != nil {
		return nil
	}
	defer unix.Close(fd)
	app, e := packageOpen(fd, item.ID, unix.O_PATH|unix.O_DIRECTORY)
	if e != nil {
		return nil
	}
	defer unix.Close(app)
	// Read one extra byte to distinguish a longer target with the same prefix.
	target := make([]byte, packageVersionBytes+1)
	n, e := unix.Readlinkat(app, "current", target)
	if e != nil || string(target[:n]) != item.Version {
		return nil
	}
	w := &packageTree{budget: budget, stamps: map[string]unix.Stat_t{}}
	if !w.walk(ctx, app, item.Version, "", 0) || w.stamps["/manifest.yaml"].Mode&unix.S_IFMT != unix.S_IFREG {
		return nil
	}
	n, e = unix.Readlinkat(app, "current", target)
	if e != nil || string(target[:n]) != item.Version {
		return nil
	}
	return w
}

func measurePackages(ctx context.Context, root string, items []packageRow) {
	// Two independent bounded walks catch changed names, links and metadata.
	first := make([]*packageTree, len(items))
	a, b := walkBudget{10000, 2 << 20}, walkBudget{10000, 2 << 20}
	for i, item := range items {
		if ctx.Err() != nil {
			return
		}
		first[i] = currentPackage(ctx, root, item, &a)
	}
	for i, item := range items {
		if ctx.Err() != nil {
			return
		}
		if first[i] == nil {
			continue
		}
		last := currentPackage(ctx, root, item, &b)
		if last != nil && maps.Equal(first[i].stamps, last.stamps) {
			items[i].Expanded = &last.total
		}
	}
}
