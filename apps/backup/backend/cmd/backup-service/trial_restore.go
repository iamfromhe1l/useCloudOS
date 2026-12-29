//go:build linux

package main

import (
	"archive/tar"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"path"
	"strings"
)

var errTreeLimit = errors.Join(errInvalidArchive, errors.New("archive tree exceeds limits"))
var errContentMismatch = errors.New("restored content does not match the backup checksum")

// A nil digest denotes a legacy restore point. Never backfill from a restore.
// Reuse the trial's full read, or read the staged bytes once before download.
func checkStagedContent(ctx context.Context, source io.Reader, size int64, folder, trial bool, expected *string) (trialRestoreResult, error) {
	return checkStagedBounded(ctx, source, size, folder, trial, expected, false)
}

func checkStagedBounded(ctx context.Context, source io.Reader, size int64, folder, trial bool, expected *string, diff bool) (trialRestoreResult, error) {
	digest := sha256.New()
	if expected != nil {
		source = io.TeeReader(source, digest)
	}
	result, err := verifyTrialBounded(ctx, source, size, folder && trial, diff)
	if err != nil {
		return trialRestoreResult{}, err
	}
	if expected != nil {
		if hex.EncodeToString(digest.Sum(nil)) != *expected {
			return trialRestoreResult{}, errContentMismatch
		}
		result.ContentVerified = true
	}
	return result, ctx.Err()
}

type trialRestoreResult struct {
	ContentVerified bool  `json:"contentVerified"`
	Bytes           int64 `json:"bytes"`
	Folder          bool  `json:"folder"`
	Files           int   `json:"files"`
	Dirs            int   `json:"directories"`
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
	return verifyTrialBounded(ctx, source, size, folder, false)
}

func verifyTrialBounded(ctx context.Context, source io.Reader, size int64, folder bool, diff bool) (trialRestoreResult, error) {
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
	pathBudget := subtreeIndex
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
		if err == nil && len(entries) >= maxArchiveEntries {
			return trialRestoreResult{}, errTreeLimit
		}
		if err != nil {
			return trialRestoreResult{}, errInvalidArchive
		}
		name, entry, err := snapshotArchiveEntry(header)
		if err != nil {
			return trialRestoreResult{}, err
		}
		depth := strings.Count(name, "/") + 1
		if depth > maxArchiveDepth || entry.Directory && depth >= maxArchiveDepth {
			return trialRestoreResult{}, errTreeLimit
		}
		if entry.Directory && entry.Size != 0 {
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
		if diff {
			pathBudget -= len(name)
			if pathBudget < 0 {
				return trialRestoreResult{}, errDiffLimit
			}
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
