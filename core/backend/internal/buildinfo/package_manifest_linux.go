//go:build linux

package buildinfo

import (
	"os"
	"syscall"
)

// Fixed, package-owned locations for the disposable fixture manifest. The
// parent /usr/lib is treated as a trusted system directory; only the final
// two components are verified by descriptor-based checks. The manifest is
// informational metadata only, not attestation of a release or restart.
const (
	fixturePackageDirPath  = "/usr/lib/usecloudos-core-fixture"
	fixturePackageFileName = "package-build.json"
)

// ReadFixturePackageIdentity opens the fixed fixture manifest using only
// descriptor-relative operations and returns its parsed identity. It fails
// closed: any missing, incompatible, invalid, or unreadable state yields
// nil without exposing filesystem errors.
func ReadFixturePackageIdentity() *PackageIdentity {
	dirFD, err := syscall.Open(fixturePackageDirPath,
		syscall.O_DIRECTORY|syscall.O_NOFOLLOW|syscall.O_CLOEXEC, 0)
	if err != nil {
		return nil
	}
	defer syscall.Close(dirFD)

	var dirStat syscall.Stat_t
	if err := syscall.Fstat(dirFD, &dirStat); err != nil {
		return nil
	}
	if !trustedFixtureDir(&dirStat) {
		return nil
	}

	fileFD, err := syscall.Openat(dirFD, fixturePackageFileName,
		syscall.O_NOFOLLOW|syscall.O_NONBLOCK|syscall.O_CLOEXEC, 0)
	if err != nil {
		return nil
	}
	file := os.NewFile(uintptr(fileFD), fixturePackageFileName)
	if file == nil {
		syscall.Close(fileFD)
		return nil
	}
	defer file.Close()

	var fileStat syscall.Stat_t
	if err := syscall.Fstat(fileFD, &fileStat); err != nil {
		return nil
	}
	if !trustedFixtureFile(&fileStat) {
		return nil
	}

	identity, err := ParsePackageManifest(file)
	if err != nil {
		return nil
	}
	return identity
}

func trustedFixtureDir(stat *syscall.Stat_t) bool {
	if stat.Mode&syscall.S_IFMT != syscall.S_IFDIR {
		return false
	}
	if stat.Uid != 0 {
		return false
	}
	if stat.Mode&0o022 != 0 {
		return false
	}
	return true
}

func trustedFixtureFile(stat *syscall.Stat_t) bool {
	if stat.Mode&syscall.S_IFMT != syscall.S_IFREG {
		return false
	}
	if stat.Uid != 0 {
		return false
	}
	if stat.Mode&0o022 != 0 {
		return false
	}
	if stat.Size < 1 || stat.Size > maxPackageManifestBytes {
		return false
	}
	return true
}
