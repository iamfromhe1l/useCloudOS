//go:build linux

package main

import (
	"io"
	"os"
	"strconv"

	"golang.org/x/sys/unix"
	"usecloudos/backend/internal/supplychain"
)

// Pin before opening for I/O. No caller-supplied symlinks, including parents.
// The only magic link followed is our own still-open descriptor in procfs.
func readReport(path string) ([]byte, error) {
	return readPinnedFile(path, supplychain.MaxBytes)
}

func readPinnedFile(path string, limit int64) ([]byte, error) {
	fd, err := unix.Openat2(unix.AT_FDCWD, path, &unix.OpenHow{Flags: unix.O_PATH | unix.O_CLOEXEC, Resolve: unix.RESOLVE_NO_SYMLINKS | unix.RESOLVE_NO_MAGICLINKS})
	if err != nil {
		return nil, errReviewInput
	}
	defer unix.Close(fd)
	var pin, before, after unix.Stat_t
	if unix.Fstat(fd, &pin) != nil || pin.Mode&unix.S_IFMT != unix.S_IFREG || pin.Size <= 0 || pin.Size > limit {
		return nil, errReviewInput
	}
	readFD, err := reopenReport("/proc", fd)
	if err != nil {
		return nil, errReviewInput
	}
	f := os.NewFile(uintptr(readFD), "report")
	defer f.Close()
	stable := func(st *unix.Stat_t) bool {
		return unix.Fstat(readFD, st) == nil && st.Dev == pin.Dev && st.Ino == pin.Ino && st.Mode == pin.Mode && st.Size == pin.Size && st.Mtim == pin.Mtim && st.Ctim == pin.Ctim
	}
	if !stable(&before) {
		return nil, errReviewInput
	}
	data, err := io.ReadAll(io.LimitReader(f, limit+1))
	if err != nil || int64(len(data)) != pin.Size || !stable(&after) {
		return nil, errReviewInput
	}
	return data, nil
}

// As in Files reopenAtProc, pin the procfs root and forbid submounts
// on the way to our descriptor directory. The caller holds fd throughout.
func reopenReport(procRoot string, fd int) (int, error) {
	root, err := unix.Openat2(unix.AT_FDCWD, procRoot, &unix.OpenHow{
		Flags:   unix.O_PATH | unix.O_DIRECTORY | unix.O_CLOEXEC,
		Resolve: unix.RESOLVE_NO_SYMLINKS,
	})
	if err != nil {
		return -1, errReviewInput
	}
	defer unix.Close(root)
	var fs unix.Statfs_t
	var st unix.Stat_t
	if unix.Fstatfs(root, &fs) != nil || fs.Type != unix.PROC_SUPER_MAGIC || unix.Fstat(root, &st) != nil || st.Ino != 1 {
		return -1, errReviewInput
	}
	dir, err := unix.Openat2(root, "self/fd", &unix.OpenHow{
		Flags:   unix.O_PATH | unix.O_DIRECTORY | unix.O_CLOEXEC,
		Resolve: unix.RESOLVE_BENEATH | unix.RESOLVE_NO_XDEV | unix.RESOLVE_NO_MAGICLINKS,
	})
	if err != nil {
		return -1, errReviewInput
	}
	defer unix.Close(dir)
	if unix.Fstat(fd, &st) != nil || st.Mode&unix.S_IFMT != unix.S_IFREG {
		return -1, errReviewInput
	}
	// Follow only the numeric link for the pinned regular file. No fallback.
	return unix.Openat(dir, strconv.Itoa(fd), unix.O_RDONLY|unix.O_NONBLOCK|unix.O_CLOEXEC|unix.O_NOCTTY, 0)
}
