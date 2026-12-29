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
	fd, err := unix.Openat2(unix.AT_FDCWD, path, &unix.OpenHow{Flags: unix.O_PATH | unix.O_CLOEXEC, Resolve: unix.RESOLVE_NO_SYMLINKS | unix.RESOLVE_NO_MAGICLINKS})
	if err != nil {
		return nil, errReviewInput
	}
	defer unix.Close(fd)
	var pin, before, after unix.Stat_t
	if unix.Fstat(fd, &pin) != nil || pin.Mode&unix.S_IFMT != unix.S_IFREG || pin.Size <= 0 || pin.Size > supplychain.MaxBytes {
		return nil, errReviewInput
	}
	readFD, err := unix.Open("/proc/self/fd/"+strconv.Itoa(fd), unix.O_RDONLY|unix.O_NONBLOCK|unix.O_CLOEXEC|unix.O_NOCTTY, 0)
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
	data, err := io.ReadAll(io.LimitReader(f, supplychain.MaxBytes+1))
	if err != nil || int64(len(data)) != pin.Size || !stable(&after) {
		return nil, errReviewInput
	}
	return data, nil
}
