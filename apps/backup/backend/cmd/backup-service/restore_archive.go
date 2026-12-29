//go:build linux

package main

import (
	"archive/tar"
	"context"
	"errors"
	"io"
	"io/fs"
	"os"
	"path"
	"sort"
	"strings"
)

const archivePageSize = 100

var (
	errInvalidArchive = errors.New("snapshot archive is invalid")
	errArchiveMissing = errors.New("entry not found in this restore point")
)

type snapshotEntry struct {
	Name      string `json:"name"`
	Directory bool   `json:"directory"`
	Size      int64  `json:"size"`
}

type snapshotPage struct {
	Entries []snapshotEntry `json:"entries"`
	Next    string          `json:"next,omitempty"`
}

func validSnapshotPath(name string) bool {
	return len(name) <= maxArchiveDepth*256 && name != "." && fs.ValidPath(name) && !strings.ContainsAny(name, "\\:\x00")
}

type archiveReader struct {
	*os.File
	ctx context.Context
}

func (r archiveReader) Read(p []byte) (int, error) {
	if err := r.ctx.Err(); err != nil {
		return 0, err
	}
	return r.File.Read(p)
}

func (r archiveReader) Seek(offset int64, whence int) (int64, error) {
	if err := r.ctx.Err(); err != nil {
		return 0, err
	}
	return r.File.Seek(offset, whence)
}

func snapshotArchiveEntry(header *tar.Header) (string, snapshotEntry, error) {
	directory := header.Typeflag == tar.TypeDir
	if !directory && header.Typeflag != tar.TypeReg {
		return "", snapshotEntry{}, errInvalidArchive
	}
	// Sparse entries have a logical size that differs from the stored span.
	// Our archives contain only ordinary contiguous file payloads.
	for key := range header.PAXRecords {
		if strings.HasPrefix(key, "GNU.sparse.") {
			return "", snapshotEntry{}, errInvalidArchive
		}
	}
	name := header.Name
	if directory {
		name = strings.TrimSuffix(name, "/")
	}
	if !validSnapshotPath(name) || header.Size < 0 {
		return "", snapshotEntry{}, errInvalidArchive
	}
	return name, snapshotEntry{path.Base(name), directory, header.Size}, nil
}

func scanSnapshot(ctx context.Context, staged *os.File, visit func(string, snapshotEntry, int64) error) error {
	return scanSnapshotChecked(ctx, staged, nil, visit)
}

func scanSnapshotChecked(ctx context.Context, staged *os.File, check func(*tar.Header) error, visit func(string, snapshotEntry, int64) error) error {
	info, err := staged.Stat()
	if err != nil {
		return err
	}
	reader := tar.NewReader(archiveReader{File: staged, ctx: ctx})
	for count := 0; ; count++ {
		if err := ctx.Err(); err != nil {
			return err
		}
		header, err := reader.Next()
		if errors.Is(err, io.EOF) {
			return nil
		}
		if err != nil || count >= maxArchiveEntries {
			return errInvalidArchive
		}
		if check != nil {
			if err := check(header); err != nil {
				return err
			}
		}
		name, entry, err := snapshotArchiveEntry(header)
		if err != nil {
			return err
		}
		offset, err := staged.Seek(0, io.SeekCurrent)
		if err != nil {
			return err
		}
		if entry.Size > info.Size()-offset {
			return errInvalidArchive
		}
		if err := visit(name, entry, offset); err != nil {
			return err
		}
	}
}

func listSnapshot(ctx context.Context, staged *os.File, folder, after string) (snapshotPage, error) {
	result := snapshotPage{Entries: []snapshotEntry{}}
	current := folder
	if current == "" {
		current = "."
	}
	found := current == "."
	children := make(map[string]snapshotEntry)
	if err := scanSnapshot(ctx, staged, func(name string, entry snapshotEntry, _ int64) error {
		if name == current {
			found = entry.Directory
		}
		if path.Dir(name) == current {
			if _, duplicate := children[entry.Name]; duplicate {
				return errInvalidArchive
			}
			children[entry.Name] = entry
		}
		return nil
	}); err != nil {
		return result, err
	}
	if !found {
		return result, errArchiveMissing
	}

	names := make([]string, 0, len(children))
	for name := range children {
		if name > after {
			names = append(names, name)
		}
	}
	sort.Strings(names)
	if len(names) > archivePageSize {
		names = names[:archivePageSize]
		result.Next = names[len(names)-1]
	}
	for _, name := range names {
		result.Entries = append(result.Entries, children[name])
	}
	return result, nil
}

func snapshotFile(ctx context.Context, staged *os.File, selected string, strict bool) (*io.SectionReader, error) {
	var file *io.SectionReader
	matched := false
	// Include ancestors so a sibling directory alias cannot redirect review.
	prefixes := map[int]string{}
	if strict {
		for prefix := selected; prefix != "."; prefix = path.Dir(prefix) {
			prefixes[strings.Count(prefix, "/")] = prefix
		}
	}
	err := scanSnapshot(ctx, staged, func(name string, entry snapshotEntry, offset int64) error {
		if strict {
			if prefix, ok := prefixes[strings.Count(name, "/")]; ok && name != prefix && strings.EqualFold(name, prefix) {
				return errInvalidArchive
			}
		}
		if name != selected {
			return nil
		}
		if matched {
			return errInvalidArchive
		}
		matched = true
		if !entry.Directory {
			file = io.NewSectionReader(staged, offset, entry.Size)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	if file == nil {
		return nil, errArchiveMissing
	}
	return file, nil
}
