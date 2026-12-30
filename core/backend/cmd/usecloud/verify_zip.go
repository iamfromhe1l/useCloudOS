package main

import (
	"archive/zip"
	"bytes"
	"compress/flate"
	"encoding/binary"
	"io"
	"strings"

	"usecloudos/backend/internal/apppackage"
	"usecloudos/backend/internal/manifest"
)

// Require the classic, comment-free layout from pack/sign. Bound the
// central directory before zip.NewReader allocates per-record objects.
func classicDirectory(data []byte) bool {
	if len(data) < 22 || len(data) > apppackage.MaxArchiveBytes {
		return false
	}
	e := data[len(data)-22:]
	u16, u32 := binary.LittleEndian.Uint16, binary.LittleEndian.Uint32
	if u32(e) != 0x06054b50 || u32(e[4:]) != 0 || u16(e[20:]) != 0 {
		return false
	}
	n := int(u16(e[10:]))
	if n < 2 || n > 2048 || int(u16(e[8:])) != n || uint64(u32(e[12:]))+uint64(u32(e[16:])) != uint64(len(data)-22) {
		return false
	}
	dir := data[u32(e[16:]) : len(data)-22]
	for range n {
		if len(dir) < 46 || u32(dir) != 0x02014b50 || u16(dir[32:]) != 0 || u16(dir[34:]) != 0 {
			return false
		}
		name, extra := int(u16(dir[28:])), int(u16(dir[30:]))
		if name == 0 || name > 512 || extra > 9 || 46+name+extra > len(dir) {
			return false
		}
		dir = dir[46+name+extra:]
	}
	return len(dir) == 0
}

// Match ZIP records as they are written without allocating a second archive.
type zipComparison []byte

func (remaining *zipComparison) Write(p []byte) (int, error) {
	if !bytes.HasPrefix(*remaining, p) {
		return 0, errPinnedInput
	}
	*remaining = (*remaining)[len(p):]
	return len(p), nil
}

func strictPackageZIP(data []byte) ([]byte, bool) {
	if !classicDirectory(data) {
		return nil, false
	}
	z, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return nil, false
	}
	files, dirs := map[string]bool{}, map[string]string{}
	var expanded uint64
	var sig []byte
	canonical := zipComparison(data)
	w := zip.NewWriter(&canonical)
	for _, f := range z.File {
		if !manifest.SafePath(f.Name) || !f.Mode().IsRegular() || f.Flags != 8 || f.Method != zip.Deflate ||
			f.UncompressedSize64 > apppackage.MaxExpandedBytes-expanded || f.CompressedSize64 > uint64(len(canonical)) {
			return nil, false
		}
		expanded += f.UncompressedSize64
		// Allow only the optional modification timestamp written by Pack.
		if len(f.Extra) != 0 && (len(f.Extra) != 9 || !bytes.HasPrefix(f.Extra, []byte{0x55, 0x54, 5, 0, 1})) {
			return nil, false
		}
		key := strings.ToLower(f.Name)
		if files[key] || dirs[key] != "" || strings.HasSuffix(key, ".") {
			return nil, false
		}
		files[key] = true
		for i, c := range key {
			if c != '/' {
				continue
			}
			prefix := key[:i]
			if files[prefix] || strings.HasSuffix(prefix, ".") || dirs[prefix] != "" && dirs[prefix] != f.Name[:i] {
				return nil, false
			}
			dirs[prefix] = f.Name[:i]
		}
		// A raw copy reproduces local headers, offsets and data descriptors
		// without recompression. Bound accumulated raw data even for overlaps.
		if w.Copy(f) != nil {
			return nil, false
		}
		offset, err := f.DataOffset()
		if err != nil || offset < 0 || offset > int64(len(data))-int64(f.CompressedSize64) {
			return nil, false
		}
		compressed := bytes.NewReader(data[offset : offset+int64(f.CompressedSize64)])
		r := flate.NewReader(compressed)
		n, err := io.Copy(io.Discard, io.LimitReader(r, int64(f.UncompressedSize64)+1))
		if r.Close() != nil || err != nil || n != int64(f.UncompressedSize64) || compressed.Len() != 0 {
			return nil, false
		}
		if f.Name == "signature/signature.json" {
			if f.UncompressedSize64 > 16384 {
				return nil, false
			}
			entry, err := f.Open()
			if err != nil {
				return nil, false
			}
			sig, err = io.ReadAll(io.LimitReader(entry, 16385))
			if entry.Close() != nil || err != nil {
				return nil, false
			}
		}
	}
	if len(sig) == 0 || w.Close() != nil || len(canonical) != 0 {
		return nil, false
	}
	return sig, true
}
