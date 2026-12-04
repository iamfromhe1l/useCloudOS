package buildinfo

import (
	"syscall"
	"testing"
)

func TestFixtureManifestOwnerAndMode(t *testing.T) {
	for _, test := range []struct {
		name      string
		mode      uint32
		uid       uint32
		size      int64
		dir, file bool
	}{
		{"package directory", syscall.S_IFDIR | 0o755, 0, 0, true, false},
		{"writable directory", syscall.S_IFDIR | 0o775, 0, 0, false, false},
		{"non-root directory", syscall.S_IFDIR | 0o755, 1000, 0, false, false},
		{"manifest", syscall.S_IFREG | 0o644, 0, 100, false, true},
		{"max manifest", syscall.S_IFREG | 0o644, 0, 512, false, true},
		{"oversize", syscall.S_IFREG | 0o644, 0, 513, false, false},
		{"empty", syscall.S_IFREG | 0o644, 0, 0, false, false},
		{"world writable", syscall.S_IFREG | 0o646, 0, 100, false, false},
		{"non-root file", syscall.S_IFREG | 0o644, 1000, 100, false, false},
		{"named pipe", syscall.S_IFIFO | 0o644, 0, 100, false, false},
		{"symbolic link", syscall.S_IFLNK | 0o755, 0, 100, false, false},
	} {
		t.Run(test.name, func(t *testing.T) {
			st := syscall.Stat_t{Mode: test.mode, Uid: test.uid, Size: test.size}
			if got := trustedFixtureDir(&st); got != test.dir {
				t.Errorf("trustedFixtureDir() = %v; want %v", got, test.dir)
			}
			if got := trustedFixtureFile(&st); got != test.file {
				t.Errorf("trustedFixtureFile() = %v; want %v", got, test.file)
			}
		})
	}
}
