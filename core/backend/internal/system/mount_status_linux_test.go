//go:build linux

package system

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strings"
	"syscall"
	"testing"
)

const rootLine = "11 1 8:1 / / rw,relatime - ext4 /dev/secret rw\n"

func TestMountStatus(t *testing.T) {
	for _, tc := range []struct {
		name, extra, resolved string
		flags                 int64
		mode                  MountMode
		relation              RootMountRelation
	}{
		{"alias", "12 11 8:2 / /database ro - ext4 hidden ro\n", "/data", 32, MountReadWrite, SameRootMount},
		{"symlink alias", "", "/var/lib/alias", 32, MountReadWrite, SameRootMount},
		{"bind same device", "12 11 8:1 /private /data ro,nosuid shared:1 - ext4 /dev/secret rw\n", "/data", 33, MountReadOnly, DifferentRootMount},
		{"readonly superblock", "12 11 8:2 / /data rw - ext4 hidden ro\n", "/data", 33, MountReadOnly, DifferentRootMount},
		{"nested escaped", "12 11 8:2 / /nested rw - ext4 hidden rw\n13 12 8:3 / /nested/a\\040b ro - ext4 hidden ro\n", "/nested/a b/alias", 33, MountReadOnly, DifferentRootMount},
		{"stacked", "12 11 8:2 / /data ro - ext4 hidden ro\n13 12 8:3 / /data rw - ext4 other rw\n", "/data", 32, MountModeUnknown, RootMountUnknown},
		{"conflicting flags", "", "/data", 33, MountModeUnknown, SameRootMount},
		{"flags unavailable", "", "/data", 0, MountModeUnknown, SameRootMount},
		{"ambiguous options", "12 11 8:2 / /data rw,ro - ext4 hidden ro\n", "/data", 33, MountModeUnknown, DifferentRootMount},
		{"missing mode", "12 11 8:2 / /data nodev - ext4 hidden rw\n", "/data", 32, MountModeUnknown, DifferentRootMount},
	} {
		t.Run(tc.name, func(t *testing.T) {
			resolve := func(path string) (string, error) {
				if path == "/data" {
					return tc.resolved, nil
				}
				return path, nil
			}
			stat := func(path string, s *syscall.Statfs_t) error {
				s.Blocks, s.Bfree, s.Bavail, s.Bsize = 100, 40, 30, 1024
				s.Flags = 32
				if path == tc.resolved {
					s.Flags = tc.flags
				}
				return nil
			}
			got, err := collectFilesystems(context.Background(), strings.NewReader(rootLine+tc.extra), resolve, stat)
			if err != nil || len(got) != 2 {
				t.Fatalf("rows: %+v %v", got, err)
			}
			if got[0].RootMountRelation != "" || got[0].MountMode != MountReadWrite || got[1].RootMountRelation != tc.relation || got[1].MountMode != tc.mode {
				t.Fatalf("diagnostics: %+v", got)
			}
			if got[1].MountPoint != "/data" || got[1].TotalBytes != 102400 || got[1].AvailableBytes != 30720 || got[1].UsedBytes != 61440 || got[1].UsagePercent != 60 {
				t.Fatalf("capacity changed: %+v", got)
			}
			raw, err := json.Marshal(got)
			if err != nil || strings.Contains(string(raw), "secret") || strings.Contains(string(raw), "private") || strings.Contains(string(raw), "alias") {
				t.Fatalf("exposed mount details: %s", raw)
			}
		})
	}
}

func TestMountFailures(t *testing.T) {
	resolve := func(path string) (string, error) {
		if path == "/data" {
			return "", os.ErrNotExist
		}
		return path, nil
	}
	stat := func(_ string, _ *syscall.Statfs_t) error { return nil }
	rows, err := collectFilesystems(context.Background(), strings.NewReader(rootLine), resolve, stat)
	if err != nil || len(rows) != 1 || rows[0].MountPoint != "/" {
		t.Fatalf("missing data: %+v %v", rows, err)
	}
	rows, err = collectFilesystems(context.Background(), strings.NewReader(rootLine), resolve, func(string, *syscall.Statfs_t) error { return os.ErrPermission })
	if !errors.Is(err, os.ErrPermission) || rows != nil {
		t.Fatal("failed stat returned capacity")
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	rows, err = collectFilesystems(ctx, strings.NewReader(rootLine), func(path string) (string, error) { return path, nil }, func(path string, _ *syscall.Statfs_t) error {
		if path == "/data" {
			cancel()
		}
		return nil
	})
	if !errors.Is(err, context.Canceled) || rows != nil {
		t.Fatal("returned readings after cancellation")
	}
	if _, err = collectFilesystems(ctx, nil, nil, nil); !errors.Is(err, context.Canceled) {
		t.Fatal("cancelled before I/O")
	}
}

func TestMountInputBounds(t *testing.T) {
	for _, bad := range []string{rootLine, "invalid\n", "x 1 8:1 / /data rw - ext4 hidden rw\n", "12 1 8:2 / /data/../other rw - ext4 hidden rw\n", "12 1 8:2 / /data rw - ext4\n", strings.Repeat("x", 65537)} {
		if rows, err := parseMountInfo(context.Background(), strings.NewReader(rootLine+bad)); err == nil || rows != nil {
			t.Fatal("accepted malformed or partial table")
		}
	}
	for _, padding := range []int{0, 4096} {
		var buf strings.Builder
		for i := 1; i <= maxMountEntries+1 && buf.Len() <= maxMountBytes; i++ {
			fmt.Fprintf(&buf, "%d 1 8:1 / /p%d rw - ext4 hidden rw%s\n", i, i, strings.Repeat("x", padding))
		}
		if rows, err := parseMountInfo(context.Background(), strings.NewReader(buf.String())); err == nil || rows != nil {
			t.Fatal("accepted oversized table")
		}
	}
}

func TestMountFinalRecordRequiresLF(t *testing.T) {
	const data = "12 11 8:2 / /data rw - ext4 hidden rw"
	if rows, err := parseMountInfo(context.Background(), strings.NewReader(rootLine+data+"\n")); err != nil || len(rows) != 2 {
		t.Fatalf("complete table: %v, %v", rows, err)
	}
	if rows, err := parseMountInfo(context.Background(), strings.NewReader(rootLine+data)); err == nil || rows != nil {
		t.Fatalf("accepted unterminated table: %v, %v", rows, err)
	}
}
