package system

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"
)

func TestBacking(t *testing.T) {
	const md = "devices/virtual/block/md0"
	const disk = "devices/block/sda"
	for _, mode := range []string{"ready", "cycle", "missing", "wrong", "duplicate identity", "unreadable", "self", "changed"} {
		t.Run(mode, func(t *testing.T) {
			r := fixtureSys(t)
			fixtureDisk(t, r, md, "9:0", "4", false)
			fixtureDisk(t, r, disk, "8:0", "8", false)
			fixtureDisk(t, r, disk+"/sda1", "8:1", "4", true)
			link := func(src, dst string) {
				if err := r.Symlink(dst, src); err != nil {
					t.Fatal(err)
				}
			}
			link(md+"/slaves/sda1", "../../../../block/sda/sda1")
			switch mode {
			case "cycle":
				link(disk+"/slaves/md0", "../../../virtual/block/md0")
			case "missing":
				link(md+"/slaves/sdb", "../../../../block/sdb")
			case "wrong":
				link(md+"/slaves/sda", "../../../../block/sda/sda1")
			case "duplicate identity":
				fixtureDisk(t, r, "devices/block/sdb", "8:1", "4", false)
			case "unreadable":
				if e := r.Remove(disk + "/slaves"); e != nil {
					t.Fatal(e)
				}
			case "self":
				link(md+"/slaves/md0", "..")
			case "changed":
				d, n, dir, _ := observe(t.Context(), r, "sda")
				info, _ := r.Stat(disk)
				keys := map[string]deviceKey{"sda": {n, dir, info, d}}
				for _, name := range []string{"md0", "sda1"} {
					d, n, dir, _ := observe(t.Context(), r, name)
					info, _ := r.Stat(dir)
					keys[name] = deviceKey{n, dir, info, d}
				}
				if !sameDevices(t.Context(), r, keys) {
					t.Fatal("stable")
				}
				if e := r.WriteFile(disk+"/dev", []byte("8:2\n"), 0600); e != nil {
					t.Fatal(e)
				}
				if sameDevices(t.Context(), r, keys) {
					t.Fatal("changed identity")
				}
				return
			}
			inv, e := inventory(t.Context(), r, []mountInfo{{device: "9:0", mode: MountReadOnly}})
			if e != nil {
				t.Fatal(e)
			}
			if mode != "ready" {
				if !inv.Partial || inv.Backing != nil {
					t.Fatal(inv)
				}
				return
			}
			b, _ := json.Marshal(inv)
			if inv.Partial || strings.Join(inv.Backing["md0"], ",") != "sda1" || inv.Backing["sda"] == nil || strings.Contains(string(b), "8:1") || strings.Contains(string(b), "devices/") {
				t.Fatal(string(b))
			}
		})
	}
}

func TestBackingEdgeLimit(t *testing.T) {
	r := fixtureSys(t)
	for i := 0; i < 24; i++ {
		dir := fmt.Sprintf("devices/block/d%d", i)
		fixtureDisk(t, r, dir, fmt.Sprintf("8:%d", i), "4", false)
		for j := 0; j < i; j++ {
			name := fmt.Sprintf("d%d", j)
			if err := r.Symlink("../../"+name, dir+"/slaves/"+name); err != nil {
				t.Fatal(err)
			}
		}
	}
	inv, e := inventory(t.Context(), r, []mountInfo{{device: "8:0", mode: MountReadOnly}})
	if e != nil || !inv.Partial || inv.Backing != nil {
		t.Fatal(inv, e)
	}
}
