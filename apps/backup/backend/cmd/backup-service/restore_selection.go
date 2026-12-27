//go:build linux

package main

import (
	"archive/tar"
	"bytes"
	"context"
	"io"
	"net/url"
	"os"
	"strings"
	"unicode"
)

const (
	maxSelectionFiles = 32
	maxSelectionBytes = 8 << 20
	maxSelectionQuery = 8192
)

// The invalid single-file path makes older services reject a selection
// instead of silently sending the entire backup.
func validSelection(q url.Values) bool {
	if len(q) != 4 || len(q["plan"]) != 1 || q.Get("plan") == "" || len(q["snapshot"]) != 1 || q.Get("snapshot") == "" ||
		len(q["file"]) != 1 || q.Get("file") != "." || len(q["pick"]) == 0 || len(q["pick"]) > maxSelectionFiles {
		return false
	}
	for i, name := range q["pick"] {
		if !validSnapshotPath(name) || strings.IndexFunc(name, unicode.IsControl) >= 0 {
			return false
		}
		for _, previous := range q["pick"][:i] {
			if strings.EqualFold(previous, name) {
				return false
			}
		}
	}
	return true
}

// prepareRestore has already checked any recorded digest. Apply the complete
// trial tree/framing checks even to legacy archives before exporting a subset.
func selectedArchive(ctx context.Context, f *os.File, names []string) (*bytes.Reader, error) {
	info, err := f.Stat()
	if err != nil {
		return nil, err
	}
	if _, err = verifyTrialRestore(ctx, f, info.Size(), true); err != nil {
		return nil, err
	}
	if _, err = f.Seek(0, io.SeekStart); err != nil {
		return nil, err
	}
	wanted := make(map[string]bool, len(names))
	for _, name := range names {
		wanted[name] = true
	}
	var out bytes.Buffer
	// Fixed allowance for TAR headers, PAX paths (bounded query) and padding.
	writer := tar.NewWriter(&limitedStage{Writer: &out, remaining: maxSelectionBytes + 128*1024})
	remaining := int64(maxSelectionBytes)
	err = scanSnapshot(ctx, f, func(name string, entry snapshotEntry, offset int64) error {
		if !wanted[name] {
			return nil
		}
		if entry.Directory || entry.Size > remaining {
			return errInvalidArchive
		}
		remaining -= entry.Size
		delete(wanted, name)
		if err := writer.WriteHeader(&tar.Header{Name: name, Mode: 0600, Size: entry.Size, Typeflag: tar.TypeReg, Format: tar.FormatPAX}); err != nil {
			return err
		}
		_, err := io.CopyN(writer, &boundedInput{ctx: ctx, reader: io.NewSectionReader(f, offset, entry.Size), remaining: entry.Size}, entry.Size)
		return err
	})
	if err != nil {
		return nil, err
	}
	if len(wanted) != 0 {
		return nil, errArchiveMissing
	}
	if err = writer.Close(); err != nil {
		return nil, err
	}
	if err = ctx.Err(); err != nil {
		return nil, err
	}
	return bytes.NewReader(out.Bytes()), nil
}
