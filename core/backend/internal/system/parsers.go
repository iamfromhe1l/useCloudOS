package system

import (
	"bufio"
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"math"
	"path/filepath"
	"strconv"
	"strings"
)

func parseOSRelease(input string) (OSInfo, error) {
	values := make(map[string]string)
	scanner := bufio.NewScanner(strings.NewReader(input))
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		key, raw, ok := strings.Cut(line, "=")
		if !ok {
			continue
		}
		key = strings.TrimSpace(key)
		if key == "" {
			continue
		}
		value, err := parseOSReleaseValue(strings.TrimSpace(raw))
		if err != nil {
			return OSInfo{}, fmt.Errorf("parse %s: %w", key, err)
		}
		values[key] = value
	}
	if err := scanner.Err(); err != nil {
		return OSInfo{}, fmt.Errorf("scan os-release: %w", err)
	}

	name := values["NAME"]
	if name == "" {
		name = values["PRETTY_NAME"]
	}
	if name == "" {
		return OSInfo{}, errors.New("os-release does not contain NAME")
	}

	version := values["VERSION_ID"]
	if version == "" {
		version = values["VERSION"]
	}
	return OSInfo{Name: name, Version: version}, nil
}

func parseOSReleaseValue(value string) (string, error) {
	if len(value) < 2 {
		return value, nil
	}
	quote := value[0]
	if quote != '\'' && quote != '"' {
		return value, nil
	}
	if value[len(value)-1] != quote {
		return "", errors.New("unterminated quoted value")
	}
	value = value[1 : len(value)-1]
	if quote == '\'' {
		return value, nil
	}

	var result strings.Builder
	for index := 0; index < len(value); index++ {
		if value[index] == '\\' && index+1 < len(value) {
			next := value[index+1]
			if next == '\\' || next == '"' || next == '$' || next == '`' {
				result.WriteByte(next)
				index++
				continue
			}
		}
		result.WriteByte(value[index])
	}
	return result.String(), nil
}

func parseMemInfo(input string) (Memory, error) {
	values := make(map[string]uint64)
	scanner := bufio.NewScanner(strings.NewReader(input))
	for scanner.Scan() {
		fields := strings.Fields(scanner.Text())
		if len(fields) < 2 {
			continue
		}
		key := strings.TrimSuffix(fields[0], ":")
		if key != "MemTotal" && key != "MemAvailable" {
			continue
		}
		amount, err := strconv.ParseUint(fields[1], 10, 64)
		if err != nil {
			return Memory{}, fmt.Errorf("parse %s: %w", key, err)
		}
		if len(fields) < 3 || fields[2] != "kB" {
			unit := "missing"
			if len(fields) >= 3 {
				unit = fields[2]
			}
			return Memory{}, fmt.Errorf("unsupported unit for %s: %s", key, unit)
		}
		if amount > math.MaxUint64/1024 {
			return Memory{}, fmt.Errorf("%s overflows bytes", key)
		}
		values[key] = amount * 1024
	}
	if err := scanner.Err(); err != nil {
		return Memory{}, fmt.Errorf("scan meminfo: %w", err)
	}

	total, hasTotal := values["MemTotal"]
	available, hasAvailable := values["MemAvailable"]
	if !hasTotal || !hasAvailable {
		return Memory{}, errors.New("meminfo is missing MemTotal or MemAvailable")
	}
	if available > total || total == 0 {
		return Memory{}, errors.New("meminfo contains invalid memory values")
	}
	used := total - available
	return Memory{
		TotalBytes:     total,
		AvailableBytes: available,
		UsedBytes:      used,
		UsagePercent:   roundPercent(float64(used) / float64(total) * 100),
	}, nil
}

func parseCPUStat(input string) (CPUStats, error) {
	scanner := bufio.NewScanner(strings.NewReader(input))
	for scanner.Scan() {
		fields := strings.Fields(scanner.Text())
		if len(fields) == 0 || fields[0] != "cpu" {
			continue
		}
		if len(fields) < 5 {
			return CPUStats{}, errors.New("aggregate CPU line has too few counters")
		}

		counters := make([]uint64, 0, 8)
		for _, field := range fields[1:] {
			value, err := strconv.ParseUint(field, 10, 64)
			if err != nil {
				return CPUStats{}, fmt.Errorf("parse CPU counter: %w", err)
			}
			counters = append(counters, value)
			if len(counters) == 8 {
				break
			}
		}

		var total uint64
		for _, value := range counters {
			if math.MaxUint64-total < value {
				return CPUStats{}, errors.New("CPU counters overflow")
			}
			total += value
		}
		idle := counters[3]
		if len(counters) > 4 {
			idle += counters[4]
		}
		return CPUStats{Total: total, Idle: idle}, nil
	}
	if err := scanner.Err(); err != nil {
		return CPUStats{}, fmt.Errorf("scan proc stat: %w", err)
	}
	return CPUStats{}, errors.New("proc stat does not contain aggregate CPU counters")
}

func parseUptime(input string) (uint64, error) {
	fields := strings.Fields(input)
	if len(fields) == 0 {
		return 0, errors.New("proc uptime is empty")
	}
	seconds, err := strconv.ParseFloat(fields[0], 64)
	if err != nil || seconds < 0 {
		return 0, errors.New("proc uptime contains an invalid value")
	}
	return uint64(seconds), nil
}

type mountInfo struct {
	device     string
	MountPoint string
	Filesystem string
	id         uint64
	mode       MountMode
}

const (
	maxMountBytes   = 4 << 20
	maxMountEntries = 16384
)

func parseMountInfo(ctx context.Context, input io.Reader) ([]mountInfo, error) {
	limited := &io.LimitedReader{R: input, N: maxMountBytes + 1}
	scanner := bufio.NewScanner(limited)
	// Unlike ScanLines, mountinfo must not accept a valid-looking prefix at EOF.
	scanner.Split(func(data []byte, atEOF bool) (int, []byte, error) {
		if atEOF && len(data) > 0 && bytes.IndexByte(data, '\n') < 0 {
			return 0, nil, errors.New("unterminated mountinfo record")
		}
		return bufio.ScanLines(data, atEOF)
	})
	var mounts []mountInfo
	ids := make(map[uint64]bool)
	for scanner.Scan() {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		if len(mounts) >= maxMountEntries {
			return nil, errors.New("too many mount entries")
		}
		// Linux uses ASCII spaces as separators. Unicode whitespace can be part of a name.
		left, right, ok := strings.Cut(scanner.Text(), " - ")
		fields := strings.SplitN(left, " ", 7)
		tail := strings.SplitN(right, " ", 3)
		if !ok || len(fields) < 6 || len(tail) != 3 || tail[0] == "" || tail[1] == "" || strings.Contains(tail[2], " ") || !filepath.IsAbs(fields[4]) || !filepath.IsAbs(fields[3]) {
			return nil, errors.New("invalid mountinfo line")
		}
		_, parentErr := strconv.ParseUint(fields[1], 10, 64)
		major, minor, _ := strings.Cut(fields[2], ":")
		_, majorErr := strconv.ParseUint(major, 10, 32)
		_, minorErr := strconv.ParseUint(minor, 10, 32)
		if parentErr != nil || majorErr != nil || minorErr != nil {
			return nil, errors.New("invalid mountinfo metadata")
		}
		point := unescapeMountInfo(fields[4])
		if filepath.Clean(point) != point || strings.ContainsRune(point, 0) {
			return nil, errors.New("invalid mount path")
		}
		id, err := strconv.ParseUint(fields[0], 10, 64)
		if err != nil || id == 0 || ids[id] {
			return nil, errors.New("invalid mount identity")
		}
		ids[id] = true
		mounts = append(mounts, mountInfo{
			device:     fields[2],
			MountPoint: point,
			Filesystem: tail[0],
			id:         id,
			mode:       effectiveMountMode(fields[5], tail[2]),
		})
	}
	if err := scanner.Err(); err != nil {
		return nil, fmt.Errorf("scan mountinfo: %w", err)
	}
	if limited.N == 0 {
		return nil, errors.New("mountinfo exceeds size limit")
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	return mounts, nil
}

func optionMode(options string) MountMode {
	mode := MountModeUnknown
	for _, option := range strings.Split(options, ",") {
		if option == "" {
			return MountModeUnknown
		}
		if option != "ro" && option != "rw" {
			continue
		}
		if mode != MountModeUnknown {
			return MountModeUnknown
		}
		if option == "ro" {
			mode = MountReadOnly
		} else {
			mode = MountReadWrite
		}
	}
	return mode
}

func effectiveMountMode(mountOptions, superOptions string) MountMode {
	mount, super := optionMode(mountOptions), optionMode(superOptions)
	if mount == MountModeUnknown || super == MountModeUnknown {
		return MountModeUnknown
	}
	if mount == MountReadOnly || super == MountReadOnly {
		return MountReadOnly
	}
	return MountReadWrite
}

var mountEscapes = strings.NewReplacer(
	`\040`, " ",
	`\011`, "\t",
	`\012`, "\n",
	`\134`, `\`,
)

func unescapeMountInfo(value string) string {
	return mountEscapes.Replace(value)
}

func findMount(path string, mounts []mountInfo) (mountInfo, bool) {
	path = filepath.Clean(path)
	var best mountInfo
	seen := map[string]bool{}
	ambiguous := false
	for _, mount := range mounts {
		point := mount.MountPoint
		if path != point && point != "/" && !strings.HasPrefix(path, point+"/") {
			continue
		}
		if seen[point] {
			ambiguous = true
		}
		seen[point] = true
		if len(point) > len(best.MountPoint) {
			best = mount
		}
	}
	// A stacked ancestor can obscure children. Preserve the original type
	// selection for capacity reporting, but do not infer which mount is visible.
	if ambiguous {
		best.id = 0
		best.mode = MountModeUnknown
	}
	return best, best.MountPoint != ""
}

func isUserFilesystem(filesystem string) bool {
	pseudo := map[string]struct{}{
		"autofs": {}, "bpf": {}, "cgroup": {}, "cgroup2": {}, "configfs": {},
		"debugfs": {}, "devpts": {}, "devtmpfs": {}, "efivarfs": {}, "fusectl": {},
		"hugetlbfs": {}, "mqueue": {}, "proc": {}, "pstore": {}, "securityfs": {},
		"sysfs": {}, "tmpfs": {}, "tracefs": {},
	}
	_, excluded := pseudo[filesystem]
	return filesystem != "" && !excluded
}
