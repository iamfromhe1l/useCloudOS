package platform

import (
	"io"
	"os"
	"path/filepath"
	"strconv"

	"golang.org/x/sys/unix"
)

// Only one regular file under the configured catalog. Never follow links,
// including in the configured path, or open a device or pipe for reading.
func readReviewArchive(root, name string) ([]byte, func() bool, bool) {
	const limit = 1 << 20
	if !filepath.IsAbs(root) || root != filepath.Clean(root) || root == "/" || filepath.Base(name) != name {
		return nil, nil, false
	}
	path := filepath.Join(root, "group-review", name)
	stat := func() (unix.Stat_t, bool) {
		fd, err := unix.Openat2(unix.AT_FDCWD, path, &unix.OpenHow{Flags: unix.O_PATH | unix.O_CLOEXEC, Resolve: unix.RESOLVE_NO_SYMLINKS})
		if err != nil {
			return unix.Stat_t{}, false
		}
		defer unix.Close(fd)
		var st unix.Stat_t
		ok := unix.Fstat(fd, &st) == nil && st.Mode&unix.S_IFMT == unix.S_IFREG && st.Nlink == 1 && st.Size > 0 && st.Size <= limit
		return st, ok
	}
	fd, err := unix.Openat2(unix.AT_FDCWD, path, &unix.OpenHow{Flags: unix.O_PATH | unix.O_CLOEXEC, Resolve: unix.RESOLVE_NO_SYMLINKS})
	if err != nil {
		return nil, nil, false
	}
	defer unix.Close(fd)
	var first unix.Stat_t
	if unix.Fstat(fd, &first) != nil || first.Mode&unix.S_IFMT != unix.S_IFREG || first.Nlink != 1 || first.Size <= 0 || first.Size > limit {
		return nil, nil, false
	}
	file, err := os.Open("/proc/self/fd/" + strconv.Itoa(fd))
	if err != nil {
		return nil, nil, false
	}
	defer file.Close()
	unchanged := func() bool {
		now, ok := stat()
		return ok && first.Dev == now.Dev && first.Ino == now.Ino && first.Size == now.Size && first.Mtim == now.Mtim && first.Ctim == now.Ctim
	}
	data, err := io.ReadAll(io.LimitReader(file, limit+1))
	return data, unchanged, err == nil && int64(len(data)) == first.Size && unchanged()
}
