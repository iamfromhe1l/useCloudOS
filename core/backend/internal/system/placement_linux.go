package system

import (
	"fmt"

	"golang.org/x/sys/unix"
)

// Never persist or expose these namespace-local numbers. Only the two
// established capacity locations are eligible. Do not follow a redirected
// data directory or cause an automount to discover its backing store.
type locationID struct {
	mount  uint64
	device string
}

func statLocation(path string) locationID {
	var st unix.Statx_t
	const mask = unix.STATX_MNT_ID | unix.STATX_TYPE
	if err := unix.Statx(unix.AT_FDCWD, path, unix.AT_NO_AUTOMOUNT|unix.AT_SYMLINK_NOFOLLOW|unix.AT_STATX_DONT_SYNC, mask, &st); err != nil {
		return locationID{}
	}
	return directoryID(st)
}

func directoryID(st unix.Statx_t) locationID {
	const mask = unix.STATX_MNT_ID | unix.STATX_TYPE
	if st.Mask&mask != mask || st.Mode&unix.S_IFMT != unix.S_IFDIR || st.Mnt_id == 0 {
		return locationID{}
	}
	return locationID{st.Mnt_id, fmt.Sprintf("%d:%d", st.Dev_major, st.Dev_minor)}
}

type placementObservation struct{ system, data locationID }

func readPlacement(read func(string) locationID) placementObservation {
	return placementObservation{read("/"), read("/data")}
}

func placementRelation(before, after placementObservation, mounts []mountInfo) RootMountRelation {
	if before != after {
		return RootMountUnknown
	}
	confirmed := func(path string, id locationID) bool {
		m, ok := findMount(path, mounts)
		return ok && id.mount != 0 && id.mount == m.id && id.device == m.device && isUserFilesystem(m.Filesystem)
	}
	if !confirmed("/", before.system) || !confirmed("/data", before.data) {
		return RootMountUnknown
	}
	if before.system.mount == before.data.mount {
		return SameRootMount
	}
	return DifferentRootMount
}
