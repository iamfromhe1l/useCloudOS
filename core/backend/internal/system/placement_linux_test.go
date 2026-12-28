package system

import (
	"testing"

	"golang.org/x/sys/unix"
)

func TestPlacementEvidence(t *testing.T) {
	root := mountInfo{MountPoint: "/", Filesystem: "ext4", id: 3, device: "8:0"}
	data := mountInfo{MountPoint: "/data", Filesystem: "ext4", id: 4, device: "8:1"}
	system := locationID{3, "8:0"}
	pair := placementObservation{system, locationID{4, "8:1"}}
	shared := placementObservation{system, system}
	missing := placementObservation{system, locationID{}}
	bind := data
	bind.device = "8:0"
	separateMount := placementObservation{system, locationID{4, "8:0"}}
	pseudo := data
	pseudo.Filesystem = "autofs"
	for _, tc := range []struct {
		title       string
		first, last placementObservation
		mounts      []mountInfo
		want        RootMountRelation
	}{
		{"same", shared, shared, []mountInfo{root}, SameRootMount},
		{"distinct", pair, pair, []mountInfo{root, data}, DifferentRootMount},
		{"bind same number", separateMount, separateMount, []mountInfo{root, bind}, DifferentRootMount},
		{"missing data", missing, missing, []mountInfo{root}, RootMountUnknown},
		{"changed during read", shared, pair, []mountInfo{root, data}, RootMountUnknown},
		{"wrong number", pair, pair, []mountInfo{root, bind}, RootMountUnknown},
		{"missing table", pair, pair, nil, RootMountUnknown},
		{"ambiguous", pair, pair, []mountInfo{root, data, bind}, RootMountUnknown},
		{"automount", pair, pair, []mountInfo{root, pseudo}, RootMountUnknown},
	} {
		t.Run(tc.title, func(t *testing.T) {
			if got := placementRelation(tc.first, tc.last, tc.mounts); got != tc.want {
				t.Fatal(got)
			}
		})
	}
}

func TestPlacementOnlyFixedDirectories(t *testing.T) {
	st := unix.Statx_t{Mask: unix.STATX_MNT_ID | unix.STATX_TYPE, Mode: unix.S_IFDIR, Mnt_id: 4, Dev_major: 8, Dev_minor: 1}
	var paths []string
	pair := readPlacement(func(path string) locationID { paths = append(paths, path); return directoryID(st) })
	if len(paths) != 2 || paths[0] != "/" || paths[1] != "/data" || pair.data != (locationID{4, "8:1"}) {
		t.Fatal(paths, pair)
	}
	st.Mode = unix.S_IFLNK
	if directoryID(st) != (locationID{}) {
		t.Fatal("symlink accepted")
	}
	st.Mode = unix.S_IFDIR
	st.Mask = unix.STATX_TYPE
	if directoryID(st) != (locationID{}) {
		t.Fatal("unreported mount accepted")
	}
}
