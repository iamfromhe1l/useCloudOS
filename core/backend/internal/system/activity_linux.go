package system

import (
	"context"
	"math/bits"
	"os"
	"path"
	"reflect"
	"sort"
	"strconv"
	"strings"
	"time"
)

func (p *linuxProvider) Activity(ctx context.Context) (Activity, error) {
	root, e := os.OpenRoot("/sys")
	if e != nil {
		return Activity{}, e
	}
	defer root.Close()
	return measureLocated(ctx, root, time.Now, wait, func() (Inventory, error) { return inventoryAt(ctx, root, nil) })
}

type sample struct {
	at            time.Time
	seq           uint64
	read, write   uint64
	reads, writes uint64
	fields        int
}

func sequence(ctx context.Context, root sysfsReader, dir string) uint64 {
	raw, e := attr(ctx, root, dir+"/diskseq")
	seq, err := strconv.ParseUint(raw, 10, 64)
	if e != nil || err != nil || strconv.FormatUint(seq, 10) != raw {
		return 0
	}
	return seq
}

func diskDirectory(k deviceKey) string {
	parent := k.dir
	if k.observed.Kind == "partition" {
		parent = path.Dir(parent)
	}
	return parent
}

// Linux block/stat fields 3 and 7 count 512-byte sectors. Read one
// bounded attribute per observation. Never combine different device rows.
func sampleStat(ctx context.Context, root sysfsReader, k deviceKey, now func() time.Time) sample {
	parent := diskDirectory(k)
	seq := sequence(ctx, root, parent)
	if seq == 0 {
		return sample{}
	}
	start := now()
	raw, e := attr(ctx, root, k.dir+"/stat")
	at := now()
	if e != nil || at.Sub(start) < 0 || at.Sub(start) > 50*time.Millisecond || sequence(ctx, root, parent) != seq || strings.ContainsAny(raw, "\n\r") {
		return sample{}
	}
	fields := strings.Fields(raw)
	if len(fields) != 11 && len(fields) != 15 && len(fields) != 17 {
		return sample{}
	}
	var numbers [17]uint64
	for i, f := range fields {
		n, e := strconv.ParseUint(f, 10, 64)
		if e != nil {
			return sample{}
		}
		numbers[i] = n
	}
	return sample{at, seq, numbers[2], numbers[6], numbers[0], numbers[4], len(fields)}
}

func rates(a, b sample) *Rate {
	interval := b.at.Sub(a.at)
	if a.fields != b.fields || b.reads < a.reads || b.writes < a.writes {
		return nil
	}
	if a.seq == 0 || a.seq != b.seq || interval < time.Second || interval > 2*time.Second || b.read < a.read || b.write < a.write {
		return nil
	}
	r, w := b.read-a.read, b.write-a.write
	const limit = (1<<53 - 1) / 512
	if r > limit || w > limit {
		return nil
	}
	perSecond := func(n uint64) uint64 { // The interval is at least one second, so the quotient fits the safe bound above.
		hi, lo := bits.Mul64(n*512, uint64(time.Second))
		value, _ := bits.Div64(hi, lo, uint64(interval))
		return value
	}
	return &Rate{interval.Milliseconds(), perSecond(r), perSecond(w)}
}

func measureLocated(ctx context.Context, root sysfsReader, now func() time.Time, pause func(context.Context, time.Duration) error, inventory func() (Inventory, error)) (Activity, error) {
	if ctx.Err() != nil {
		return Activity{}, ctx.Err()
	}
	entries, ok := boundedEntries(ctx, root, "class/block", maxDevices)
	if !ok {
		return Activity{}, errUnavailable
	}
	keys := map[string]deviceKey{}
	numbers := map[string]bool{}
	names := []string{}
	for _, entry := range entries {
		n := entry.Name()
		if ctx.Err() != nil || !kernelName.MatchString(n) || keys[n].info != nil {
			return Activity{}, errUnavailable
		}
		info, e := root.Stat("class/block/" + n)
		d, num, dir, valid := observe(ctx, root, n)
		if e != nil || !valid || numbers[num] {
			return Activity{}, errUnavailable
		}
		numbers[num] = true
		keys[n] = deviceKey{num, dir, info, d}
		names = append(names, n)
	}
	sort.Strings(names)
	for _, k := range keys {
		if k.observed.Kind == "partition" {
			parent := path.Dir(k.dir)
			p := keys[path.Base(parent)]
			if p.dir != parent || p.observed.Kind == "partition" {
				return Activity{}, errUnavailable
			}
		}
	}
	result := Activity{Devices: []ActivityRow{}}
	if len(names) == 0 {
		return result, nil
	}
	// Location evidence must bracket the rate window on the same pinned sysfs
	// root. Never join independent requests by kernel name. Missing identity
	// disables the projection without suppressing unrelated device rates.
	seq := map[string]uint64{}
	for n, k := range keys {
		seq[n] = sequence(ctx, root, diskDirectory(k))
	}
	before, err := inventory()
	located := err == nil && !before.Partial && !before.Truncated && before.Backing != nil && len(before.Devices) == len(keys) && sameDevices(ctx, root, keys)
	first := map[string]sample{}
	for _, n := range names {
		if ctx.Err() != nil {
			return Activity{}, ctx.Err()
		}
		first[n] = sampleStat(ctx, root, keys[n], now)
	}
	if !sameDevices(ctx, root, keys) || pause(ctx, time.Second) != nil || ctx.Err() != nil || !sameDevices(ctx, root, keys) {
		return Activity{}, errUnavailable
	}
	for _, n := range names {
		if ctx.Err() != nil {
			return Activity{}, ctx.Err()
		}
		last := sampleStat(ctx, root, keys[n], now)
		located = located && seq[n] != 0 && first[n].seq == seq[n] && last.seq == seq[n]
		result.Devices = append(result.Devices, ActivityRow{n, rates(first[n], last)})
	}
	if located {
		after, e := inventory()
		if e == nil && reflect.DeepEqual(before, after) {
			for n, k := range keys {
				located = located && seq[n] == sequence(ctx, root, diskDirectory(k))
			}
			if located {
				result.Inventory = &after
			}
		}
	}
	if !sameDevices(ctx, root, keys) || ctx.Err() != nil {
		return Activity{}, errUnavailable
	}
	return result, nil
}
