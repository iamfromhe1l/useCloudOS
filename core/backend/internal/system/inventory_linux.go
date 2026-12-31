package system

import (
	"context"
	"errors"
	"io"
	"os"
	"path"
	"regexp"
	"sort"
	"strconv"
	"strings"
)

var devNumber = regexp.MustCompile(`^(0|[1-9][0-9]*):(0|[1-9][0-9]*)$`)

func (p *linuxProvider) Inventory(ctx context.Context) (Inventory, error) {
	return p.readInventory(ctx, nil)
}
func (p *linuxProvider) readInventory(ctx context.Context, check *healthRequest) (Inventory, error) {
	if err := ctx.Err(); err != nil {
		return Inventory{}, err
	}
	root, err := os.OpenRoot("/sys")
	if err != nil {
		return Inventory{}, err
	}
	defer root.Close()
	return inventoryAt(ctx, root, check)
}

func inventoryAt(ctx context.Context, root *os.Root, check *healthRequest) (Inventory, error) {
	before := readPlacement(statLocation)
	var mounts []mountInfo
	if f, e := os.Open("/proc/self/mountinfo"); e == nil {
		mounts, _ = parseMountInfo(ctx, f)
		f.Close()
	}
	result, err := sampleInventory(ctx, root, mounts, check)
	if err != nil {
		return Inventory{}, err
	}
	result.RootMountRelation = placementRelation(before, readPlacement(statLocation), mounts)
	return result, ctx.Err()
}

// Restricted to the read operations used by the confined sysfs sampler.
type sysfsReader interface {
	Open(string) (*os.File, error)
	Stat(string) (os.FileInfo, error)
	Lstat(string) (os.FileInfo, error)
	Readlink(string) (string, error)
}

// Only fixed attributes under kernel-provided class entries. Bound reads even
// for malformed attributes, and never fall back to /dev or an external tool.
func attr(ctx context.Context, root sysfsReader, file string) (string, error) {
	if err := ctx.Err(); err != nil {
		return "", err
	}
	f, err := root.Open(file)
	if err != nil {
		return "", err
	}
	defer f.Close()
	if err := ctx.Err(); err != nil {
		return "", err
	}
	b, err := io.ReadAll(io.LimitReader(f, 257))
	if err != nil || len(b) > 256 || len(b) < 2 || b[len(b)-1] != '\n' {
		return "", errors.New("invalid attribute")
	}
	return strings.TrimSpace(string(b)), nil
}

func observe(ctx context.Context, root sysfsReader, name string) (BlockDevice, string, string, bool) {
	d := BlockDevice{Name: name, Kind: "unknown", Mount: "unknown"}
	if ctx.Err() != nil {
		return d, "", "", false
	}
	link, err := root.Readlink("class/block/" + name)
	dir := path.Join("class/block", link)
	if err != nil || !strings.HasPrefix(dir, "devices/") || path.Base(dir) != name {
		return d, "", "", false
	}
	number, err := attr(ctx, root, dir+"/dev")
	major, minor, _ := strings.Cut(number, ":")
	_, e1 := strconv.ParseUint(major, 10, 32)
	_, e2 := strconv.ParseUint(minor, 10, 32)
	if err != nil || !devNumber.MatchString(number) || e1 != nil || e2 != nil {
		return d, "", "", false
	}
	ok := true
	part, e := attr(ctx, root, dir+"/partition")
	switch {
	case e == nil:
		if n, err := strconv.ParseUint(part, 10, 32); err == nil && n > 0 {
			d.Kind = "partition"
		} else {
			ok = false
		}
	case !errors.Is(e, os.ErrNotExist):
		ok = false
	case strings.HasPrefix(dir, "devices/virtual/"):
		d.Kind = "virtual"
	default:
		d.Kind = "disk"
		// Bus hints are not evidence of physical independence or health.
		for _, segment := range strings.Split(dir, "/") {
			switch {
			case strings.HasPrefix(segment, "usb"):
				d.Transport = "USB"
			case segment == "nvme" && d.Transport == "":
				d.Transport = "NVMe"
			case strings.HasPrefix(segment, "virtio"):
				d.Kind = "virtual"
				d.Transport = "VirtIO"
			case segment == "mmc_host" && d.Transport == "":
				d.Transport = "MMC"
			case strings.HasPrefix(segment, "ata") && d.Transport == "":
				d.Transport = "ATA"
			}
		}
		if model, e := attr(ctx, root, dir+"/device/model"); e == nil && len(model) <= 96 && strings.IndexFunc(model, func(r rune) bool { return r < 32 || r > 126 }) < 0 {
			d.Model = model
		}
	}
	size, e := attr(ctx, root, dir+"/size")
	sectors, err := strconv.ParseUint(size, 10, 64)
	if e == nil && err == nil && sectors <= ((1<<53)-1)/512 {
		bytes := sectors * 512
		d.Size = &bytes
	} else {
		ok = false
	}
	if d.Kind != "partition" {
		value, e := attr(ctx, root, dir+"/removable")
		if e == nil && (value == "0" || value == "1") {
			v := value == "1"
			d.Removable = &v
		} else {
			ok = false
		}
	}
	if last, e := attr(ctx, root, dir+"/dev"); e != nil || last != number {
		return BlockDevice{Name: name, Kind: "unknown", Mount: "unknown"}, "", "", false
	}
	return d, number, dir, ok
}

func inventory(ctx context.Context, root *os.Root, mounts []mountInfo) (Inventory, error) {
	return sampleInventory(ctx, root, mounts, nil)
}
func sampleInventory(ctx context.Context, root *os.Root, mounts []mountInfo, check *healthRequest) (Inventory, error) {
	if err := ctx.Err(); err != nil {
		return Inventory{}, err
	}
	folder, err := root.Open("class/block")
	if err != nil {
		return Inventory{}, err
	}
	defer folder.Close()
	entries, err := folder.ReadDir(maxDevices + 1)
	if err != nil && !errors.Is(err, io.EOF) {
		return Inventory{}, err
	}
	out := Inventory{Devices: []BlockDevice{}, Truncated: len(entries) > maxDevices}
	out.Partial = out.Truncated || len(mounts) == 0
	modes := map[string]string{}
	locations := map[string]string{}
	for _, m := range mounts {
		if m.MountPoint == "/" || m.MountPoint == "/data" {
			if _, exists := locations[m.MountPoint]; exists {
				locations[m.MountPoint] = ""
				out.Partial = true
			} else {
				locations[m.MountPoint] = m.device
			}
		}
		mode := string(m.mode)
		if prev, found := modes[m.device]; found && prev != mode {
			if mode == "unknown" || prev == "unknown" {
				mode = "unknown"
			} else {
				mode = "mixed"
			}
		}
		modes[m.device] = mode
	}
	counts := map[string]int{}
	names := map[string]string{}
	keys := map[string]deviceKey{}
	for _, entry := range entries[:min(len(entries), maxDevices)] {
		if err := ctx.Err(); err != nil {
			return Inventory{}, err
		}
		if !kernelName.MatchString(entry.Name()) {
			out.Partial = true
			continue
		}
		if check != nil && entry.Name() == check.name {
			check.seq = sequence(ctx, root, "class/block/"+entry.Name())
		}
		info, statErr := root.Stat("class/block/" + entry.Name())
		d, n, dir, ok := observe(ctx, root, entry.Name())
		if !ok {
			out.Partial = true
		}
		counts[n]++
		names[dir] = d.Name
		if statErr != nil || keys[d.Name].info != nil {
			out.Partial = true
		}
		keys[d.Name] = deviceKey{n, dir, info, d}
		out.Devices = append(out.Devices, d)
	}
	for i := range out.Devices {
		k := keys[out.Devices[i].Name]
		d := &out.Devices[i]
		if d.Kind == "partition" {
			d.Parent = names[path.Dir(k.dir)]
			if d.Parent == "" {
				out.Partial = true
			}
		}
		if counts[k.number] != 1 || k.number == "" {
			out.Partial = true
			continue
		}
		if out.Truncated || len(mounts) == 0 {
			continue
		}
		if mode, found := modes[k.number]; found {
			d.SystemMount = locations["/"] == k.number
			d.DataMount = locations["/data"] == k.number
			d.Mount = mode
			if mode == "unknown" {
				out.Partial = true
			}
		} else {
			d.Mount = "not-observed"
		}
	}
	if !out.Partial {
		out.Backing = readBacking(ctx, root, out.Devices, keys)
		out.Partial = out.Backing == nil
	}
	if out.Partial {
		for i := range out.Devices {
			out.Devices[i].Parent = ""
		}
	}
	if check != nil {
		check.attach(ctx, root, &out, keys)
	}
	sort.Slice(out.Devices, func(i, j int) bool { return out.Devices[i].Name < out.Devices[j].Name })
	return out, ctx.Err()
}
