package system

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path"
	"strings"
	"testing"
)

func fixtureSys(t *testing.T) *os.Root {
	t.Helper()
	r, e := os.OpenRoot(t.TempDir())
	if e != nil {
		t.Fatal(e)
	}
	t.Cleanup(func() { r.Close() })
	if err := r.MkdirAll("class/block", 0700); err != nil {
		t.Fatal(err)
	}
	return r
}

func fixtureDisk(t *testing.T, r *os.Root, dir, number, size string, partition bool) {
	t.Helper()
	if err := r.MkdirAll(dir+"/device", 0700); err != nil {
		t.Fatal(err)
	}
	if !partition {
		if err := r.Mkdir(dir+"/slaves", 0700); err != nil {
			t.Fatal(err)
		}
	}
	fields := map[string]string{"dev": number, "size": size, "removable": "1", "device/model": "Test disk"}
	if partition {
		fields["partition"] = "1"
	}
	for key, value := range fields {
		if e := r.WriteFile(dir+"/"+key, []byte(value+"\n"), 0600); e != nil {
			t.Fatal(e)
		}
	}
	if e := r.Symlink("../../"+dir, "class/block/"+path.Base(dir)); e != nil {
		t.Fatal(e)
	}
}

func TestDeviceInventory(t *testing.T) {
	r := fixtureSys(t)
	const disk = "devices/pci/usb1/block/sda"
	fixtureDisk(t, r, disk, "8:0", "1024", false)
	fixtureDisk(t, r, disk+"/sda1", "8:1", "512", true)
	fixtureDisk(t, r, "devices/virtual/block/loop0", "7:0", "0", false)
	mounts, e := parseMountInfo(t.Context(), strings.NewReader("1 0 8:1 / /data ro - ext4 /dev/private rw\n2 1 8:1 / /other rw - ext4 /dev/private rw\n"))
	if e != nil {
		t.Fatal(e)
	}
	inv, e := inventory(t.Context(), r, mounts)
	if e != nil || inv.Partial || len(inv.Devices) != 3 {
		t.Fatal(inv, e)
	}
	loop, d, p := inv.Devices[0], inv.Devices[1], inv.Devices[2]
	if loop.Kind != "virtual" || loop.Model != "" || d.Kind != "disk" || d.Transport != "USB" || d.Model != "Test disk" || d.Size == nil || *d.Size != 524288 || d.Removable == nil || !*d.Removable || d.Mount != "not-observed" || d.DataMount {
		t.Fatal(loop, d)
	}
	if p.Kind != "partition" || p.Parent != "sda" || !p.DataMount || p.Mount != "mixed" || p.Removable != nil {
		t.Fatal(p)
	}
	mounts[1].MountPoint = "/data"
	inv, _ = inventory(t.Context(), r, mounts)
	if !inv.Partial || inv.Devices[2].DataMount {
		t.Fatal(inv)
	}
	inv, _ = inventory(t.Context(), r, nil)
	if !inv.Partial || inv.Devices[2].Mount != "unknown" {
		t.Fatal(inv)
	}
}

func TestIncompleteInventory(t *testing.T) {
	r := fixtureSys(t)
	fixtureDisk(t, r, "devices/a", "8:0", "18446744073709551615", false)
	fixtureDisk(t, r, "devices/b", "8:0", "1", false)
	fixtureDisk(t, r, "devices/c", "8:2", strings.Repeat("1", 300), false)
	if e := r.Symlink("../../devices/gone", "class/block/gone"); e != nil {
		t.Fatal(e)
	}
	inv, e := inventory(t.Context(), r, []mountInfo{{device: "8:0", mode: MountReadOnly}})
	if e != nil || !inv.Partial || len(inv.Devices) != 4 || inv.Devices[0].Size != nil || inv.Devices[2].Size != nil || inv.Devices[3].Kind != "unknown" {
		t.Fatal(inv, e)
	}
	for _, d := range inv.Devices[:2] {
		if d.Mount != "unknown" {
			t.Fatal(d)
		}
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if _, e := inventory(ctx, r, nil); !errors.Is(e, context.Canceled) {
		t.Fatal(e)
	}
}

func TestBoundedInventory(t *testing.T) {
	r := fixtureSys(t)
	if got, e := inventory(t.Context(), r, []mountInfo{{device: "0:1"}}); e != nil || got.Devices == nil || len(got.Devices) != 0 {
		t.Fatal(got, e)
	}
	for i := 0; i <= maxDevices; i++ {
		if e := r.Symlink("../../devices/gone", fmt.Sprintf("class/block/test%d", i)); e != nil {
			t.Fatal(e)
		}
	}
	got, e := inventory(t.Context(), r, nil)
	if e != nil || !got.Truncated || !got.Partial || len(got.Devices) != maxDevices {
		t.Fatal(e)
	}
	r.Close()
	if _, e := inventory(t.Context(), r, nil); e == nil {
		t.Fatal("unavailable sysfs returned empty inventory")
	}
}
