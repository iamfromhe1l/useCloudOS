//go:build linux

package main

import (
	"archive/tar"
	"context"
	"errors"
	"io"
	"path"
	"strings"
)

type trialRestoreResult struct {
	Bytes  int64 `json:"bytes"`
	Folder bool  `json:"folder"`
	Files  int   `json:"files"`
	Dirs   int   `json:"directories"`
}

type trialArchiveReader struct {
	reader io.Reader
	bytes  int64
}

func (r *trialArchiveReader) Read(p []byte) (int, error) {
	n, err := r.reader.Read(p)
	r.bytes += int64(n)
	return n, err
}

func verifyTrialRestore(ctx context.Context, source io.Reader, size int64, folder bool) (trialRestoreResult, error) {
	input := &boundedInput{ctx: ctx, reader: source, remaining: maxSource}
	if !folder {
		count, err := io.Copy(io.Discard, input)
		if err != nil {
			return trialRestoreResult{}, err
		}
		if count != size {
			return trialRestoreResult{}, io.ErrUnexpectedEOF
		}
		return trialRestoreResult{Bytes: count}, ctx.Err()
	}

	result := trialRestoreResult{Folder: true}
	stream := &trialArchiveReader{reader: input} // No Seek: TAR padding is read too.
	reader := tar.NewReader(stream)
	entries := make(map[string]bool)
	const blockSize = 512
	var padding int64
	for {
		before := stream.bytes
		header, err := reader.Next()
		if err := ctx.Err(); err != nil {
			return trialRestoreResult{}, err
		}
		if errors.Is(err, io.EOF) {
			// archive/tar also accepts bare EOF; Backup writes exactly two
			// terminating blocks, with no bytes after them.
			if stream.bytes-before != padding+2*blockSize || stream.bytes != size {
				return trialRestoreResult{}, errInvalidArchive
			}
			break
		}
		if err != nil || len(entries) >= maxArchiveEntries {
			return trialRestoreResult{}, errInvalidArchive
		}
		name, entry, err := snapshotArchiveEntry(header)
		if err != nil {
			return trialRestoreResult{}, err
		}
		depth := strings.Count(name, "/") + 1
		if depth > maxArchiveDepth || entry.Directory && (depth >= maxArchiveDepth || entry.Size != 0) {
			return trialRestoreResult{}, errInvalidArchive
		}
		for component := range strings.SplitSeq(name, "/") {
			if strings.HasSuffix(component, ".") || strings.HasSuffix(component, " ") {
				return trialRestoreResult{}, errInvalidArchive
			}
		}
		if _, duplicate := entries[name]; duplicate {
			return trialRestoreResult{}, errInvalidArchive
		}
		entries[name] = entry.Directory
		if entry.Directory {
			result.Dirs++
		} else {
			result.Files++
		}
		n, err := io.Copy(io.Discard, reader)
		if err := ctx.Err(); err != nil {
			return trialRestoreResult{}, err
		}
		if err != nil || n != entry.Size {
			return trialRestoreResult{}, errInvalidArchive
		}
		padding = (blockSize - entry.Size%blockSize) % blockSize
	}
	for name := range entries {
		if parent := path.Dir(name); parent != "." && !entries[parent] {
			return trialRestoreResult{}, errInvalidArchive
		}
	}
	result.Bytes = stream.bytes
	return result, ctx.Err()
}
