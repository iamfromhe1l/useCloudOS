package system

import (
	"context"
	"errors"
	"io"
	"os"
	"path"
	"reflect"
	"sort"
)

type deviceKey struct {
	number, dir string
	info        os.FileInfo
	observed    BlockDevice
}

// Never join observations by name alone. Verify the whole class and every
// edge twice. Only snapshot-local names leave this package.
func readBacking(ctx context.Context, root *os.Root, devices []BlockDevice, keys map[string]deviceKey) map[string][]string {
	var first map[string][]string
	for pass := 0; pass < 2; pass++ {
		graph := map[string][]string{}
		backing := map[string][]string{}
		remaining := 256
		for _, d := range devices {
			if ctx.Err() != nil {
				return nil
			}
			k := keys[d.Name]
			if d.Kind == "partition" {
				if keys[d.Parent].dir != path.Dir(k.dir) || keys[d.Parent].observed.Kind == "partition" {
					return nil
				}
				graph[d.Name] = []string{d.Parent}
				continue
			}
			dir := k.dir + "/slaves"
			if info, e := root.Lstat(dir); e != nil || !info.IsDir() {
				return nil
			}
			entries, ok := boundedEntries(ctx, root, dir, remaining)
			if !ok {
				return nil
			}
			remaining -= len(entries)
			names := []string{}
			for _, entry := range entries {
				n := entry.Name()
				target, found := keys[n]
				if !found || !kernelName.MatchString(n) {
					return nil
				}
				link, e := root.Readlink(dir + "/" + n)
				if e != nil || path.IsAbs(link) || path.Join(dir, link) != target.dir {
					return nil
				}
				info, e := root.Stat(dir + "/" + n)
				if e != nil || !os.SameFile(info, target.info) {
					return nil
				}
				names = append(names, n)
			}
			sort.Strings(names)
			for i := 1; i < len(names); i++ {
				if names[i] == names[i-1] {
					return nil
				}
			}
			backing[d.Name] = names
			graph[d.Name] = names
		}
		if !acyclic(graph) || !sameDevices(ctx, root, keys) {
			return nil
		}
		if pass == 1 && !reflect.DeepEqual(first, backing) {
			return nil
		}
		first = backing
	}
	return first
}

func boundedEntries(ctx context.Context, root sysfsReader, dir string, limit int) ([]os.DirEntry, bool) {
	if ctx.Err() != nil {
		return nil, false
	}
	f, e := root.Open(dir)
	if e != nil {
		return nil, false
	}
	defer f.Close()
	if ctx.Err() != nil {
		return nil, false
	}
	entries, e := f.ReadDir(limit + 1)
	return entries, len(entries) <= limit && (e == nil || errors.Is(e, io.EOF))
}

func sameDevices(ctx context.Context, root sysfsReader, keys map[string]deviceKey) bool {
	entries, ok := boundedEntries(ctx, root, "class/block", len(keys))
	if ctx.Err() != nil || !ok || len(entries) != len(keys) {
		return false
	}
	seen := map[string]bool{}
	for _, entry := range entries {
		if ctx.Err() != nil {
			return false
		}
		n := entry.Name()
		k, found := keys[n]
		if !found || seen[n] {
			return false
		}
		seen[n] = true
		info, e := root.Stat("class/block/" + n)
		if ctx.Err() != nil || e != nil || !os.SameFile(info, k.info) {
			return false
		}
		target, err := root.Lstat(k.dir)
		if err != nil || !target.IsDir() || !os.SameFile(target, k.info) {
			return false
		}
		d, num, dir, ok := observe(ctx, root, n)
		if !ok || dir != k.dir || num != k.number || !reflect.DeepEqual(d, k.observed) {
			return false
		}
	}
	return ctx.Err() == nil
}

func acyclic(graph map[string][]string) bool {
	state := map[string]int{}
	var visit func(string) bool
	visit = func(n string) bool {
		if state[n] != 0 {
			return state[n] == 2
		}
		state[n] = 1
		for _, child := range graph[n] {
			if !visit(child) {
				return false
			}
		}
		state[n] = 2
		return true
	}
	for n := range graph {
		if !visit(n) {
			return false
		}
	}
	return true
}
