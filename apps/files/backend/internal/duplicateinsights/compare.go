// Package duplicateinsights selects same-size regular files and groups
// caller-supplied SHA-256 observations. It has no storage or I/O authority.
package duplicateinsights

import (
	"cmp"
	"errors"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"
)

const (
	MaxFiles     = 1000
	MaxHashBytes = 128 << 20
	MaxGroups    = 50
	MaxDepth     = 32      // directories below the selected folder
	MaxPathBytes = 2 << 20 // aggregate bytes of relative paths
)

var (
	ErrInvalid = errors.New("invalid duplicate search evidence")
	ErrChanged = errors.New("duplicate search source changed")
	ErrLimit   = errors.New("duplicate search input limit exceeded")
)

// File describes one regular file relative to the selected directory. The
// caller must enforce Shared authorization, hidden scope, type, no-follow
// and mount boundaries. Dev/Ino are local to this scan, never persistent IDs.
type File struct {
	Path            string
	Dev, Ino, Nlink uint64
	Size            int64
}

// Selection contains only whole same-size buckets within the read budget.
// The caller still has to bound actual reads, time and concurrent scans.
type Selection struct {
	Candidates []File
	Limited    bool
}

// Observation is private to the scan. Stable requires a full read of the
// pinned file and caller verification of identity, size, ctime and mtime.
// Recheck the entire scope before publishing a result.
type Observation struct {
	File   File     `json:"-"`
	SHA256 [32]byte `json:"-"`
	Stable bool     `json:"-"`
}

func (Observation) String() string     { return "[private observation]" }
func (o Observation) GoString() string { return o.String() }

// Group describes equality of observed size and SHA-256, not an atomic
// snapshot. Size is the logical length of one file in bytes.
type Group struct {
	Paths []string `json:"paths"`
	Size  int64    `json:"size"`
}

// RepeatedBytes is the sum of (group length - 1) * Size, never a forecast
// of reclaimable space. A nil total means no complete result was obtained.
type Result struct {
	Complete      bool    `json:"complete"`
	Reason        string  `json:"reason,omitempty"`
	Groups        []Group `json:"groups"`
	RepeatedBytes *int64  `json:"repeatedBytes,omitempty"`
}

type identity struct{ dev, ino uint64 }
type inode struct {
	size        int64
	links, seen uint64
}

// Plan never mutates files. Nlink > 1 excludes the entire inode, even
// when the other link is outside the selected folder. Paths stay byte-exact.
func Plan(files []File) (Selection, error) {
	if len(files) > MaxFiles {
		return Selection{}, ErrLimit
	}
	paths := make(map[string]bool, len(files))
	inodes := make(map[identity]inode, len(files))
	eligible := make([]File, 0, len(files))
	left := MaxPathBytes
	for _, f := range files {
		if len(f.Path) > left || len(f.Path) > 4096 || strings.Count(f.Path, "/") > MaxDepth {
			return Selection{}, ErrLimit
		}
		left -= len(f.Path)
		if !validPath(f.Path) || paths[f.Path] || f.Dev == 0 || f.Ino == 0 || f.Nlink == 0 || f.Size < 0 {
			return Selection{}, ErrInvalid
		}
		paths[f.Path] = true
		id := identity{f.Dev, f.Ino}
		prev, ok := inodes[id]
		if ok && (prev.size != f.Size || prev.links != f.Nlink || prev.seen >= f.Nlink) {
			return Selection{}, ErrChanged
		}
		inodes[id] = inode{f.Size, f.Nlink, prev.seen + 1}
		if f.Nlink == 1 && f.Size > 0 {
			eligible = append(eligible, f)
		}
	}
	// No observed regular file can simultaneously be a directory ancestor.
	for name := range paths {
		for i := 0; i < len(name); i++ {
			if name[i] == '/' && paths[name[:i]] {
				return Selection{}, ErrChanged
			}
		}
	}
	slices.SortFunc(eligible, func(a, b File) int {
		if c := cmp.Compare(a.Size, b.Size); c != 0 {
			return c
		}
		return strings.Compare(a.Path, b.Path)
	})
	var out Selection
	var remaining int64 = MaxHashBytes
	for len(eligible) > 0 {
		size := eligible[0].Size
		n := 1
		for n < len(eligible) && eligible[n].Size == size {
			n++
		}
		if n > 1 {
			// Divide first. A single untrusted size may be close to MaxInt64.
			if size > remaining/int64(n) {
				out.Limited = true
			} else {
				remaining -= size * int64(n)
				out.Candidates = append(out.Candidates, eligible[:n]...)
			}
		}
		eligible = eligible[n:]
	}
	return out, nil
}

// Validate structural boundaries independently of the traversal package,
// which imports this package. Never clean or rewrite an observed path.
func validPath(name string) bool {
	if name == "" || !utf8.ValidString(name) || strings.ContainsAny(name, "\\%") || strings.IndexFunc(name, unicode.IsControl) >= 0 {
		return false
	}
	for part := range strings.SplitSeq(name, "/") {
		if part == "" || len(part) > 255 || part == "." || part == ".." || strings.HasPrefix(part, ".upload-") {
			return false
		}
	}
	return true
}

type key struct {
	size int64
	sum  [32]byte
}

func repeated(g Group) int64 {
	// Every path counted once and every group drawn from Plan's bounded set.
	return int64(len(g.Paths)-1) * g.Size
}

// Compare regenerates Plan to reject unplanned, repeated or changed inputs.
// complete is the caller's assertion that enumeration and selected reads
// finished. A partial scan may include observed groups, never a total.
// Errors discard every group. Cancellation and loss of authority must be
// handled by the caller, not treated as permission to return partial data.
func Compare(files []File, observations []Observation, complete bool) (Result, error) {
	if len(observations) > MaxFiles {
		return Result{}, ErrLimit
	}
	plan, err := Plan(files)
	if err != nil {
		return Result{}, err
	}
	pending := make(map[string]File, len(plan.Candidates))
	for _, f := range plan.Candidates {
		pending[f.Path] = f
	}
	groups := make(map[key][]string)
	for i := range observations {
		o := &observations[i]
		if !o.Stable {
			return Result{}, ErrChanged
		}
		if len(o.File.Path) > 4096 || o.SHA256 == ([32]byte{}) {
			return Result{}, ErrInvalid
		}
		f, ok := pending[o.File.Path]
		if !ok {
			return Result{}, ErrInvalid
		}
		if o.File != f {
			return Result{}, ErrChanged
		}
		delete(pending, f.Path)
		k := key{f.Size, o.SHA256}
		groups[k] = append(groups[k], f.Path)
	}
	if complete && len(pending) > 0 {
		return Result{}, ErrInvalid
	}
	r := Result{Groups: []Group{}}
	var total int64
	for k, paths := range groups {
		if len(paths) < 2 {
			continue
		}
		slices.Sort(paths)
		group := Group{Paths: paths, Size: k.size}
		total += repeated(group)
		r.Groups = append(r.Groups, group)
	}
	slices.SortFunc(r.Groups, func(a, b Group) int {
		if c := cmp.Compare(repeated(b), repeated(a)); c != 0 {
			return c
		}
		return strings.Compare(a.Paths[0], b.Paths[0])
	})
	switch {
	case !complete:
		r.Reason = "incomplete"
	case plan.Limited:
		r.Reason = "hash_limit"
	case len(r.Groups) > MaxGroups:
		r.Reason = "group_limit"
	default:
		r.Complete = true
		r.RepeatedBytes = &total
	}
	if len(r.Groups) > MaxGroups {
		r.Groups = slices.Clone(r.Groups[:MaxGroups])
	}
	return r, nil
}
