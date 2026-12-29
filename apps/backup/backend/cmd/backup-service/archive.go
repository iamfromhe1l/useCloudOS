//go:build linux

package main

import (
	"archive/tar"
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"path"
	"strings"

	"golang.org/x/sys/unix"
)

const (
	maxArchiveEntries = 10_000
	maxArchiveDepth   = 64
)

type limitedStage struct {
	io.Writer
	remaining int64
	writeErr  error
}

func (w *limitedStage) Write(p []byte) (int, error) {
	if int64(len(p)) > w.remaining {
		return 0, errors.New("staged output exceeds 1 GiB")
	}
	n, err := w.Writer.Write(p)
	if err != nil {
		w.writeErr = err
	}
	w.remaining -= int64(n)
	return n, err
}

func archiveDirectory(ctx context.Context, output io.Writer, source *os.File) error {
	return writeDirectoryArchive(ctx, output, source, false)
}

func archiveDirectorySize(ctx context.Context, source *os.File) (int64, error) {
	counter := &limitedStage{Writer: io.Discard, remaining: maxSource}
	if err := writeDirectoryArchive(ctx, counter, source, true); err != nil {
		return 0, err
	}
	if _, err := source.Seek(0, io.SeekStart); err != nil {
		return 0, err
	}
	return maxSource - counter.remaining, nil
}

func writeDirectoryArchive(ctx context.Context, output io.Writer, source *os.File, measure bool) error {
	archive := tar.NewWriter(output)
	remaining := maxArchiveEntries
	if err := archiveEntries(ctx, archive, source, "", 0, &remaining, measure); err != nil {
		return err
	}
	return archive.Close()
}

func archiveEntries(ctx context.Context, archive *tar.Writer, dir *os.File, prefix string, depth int, remaining *int, measure bool) error {
	if depth >= maxArchiveDepth {
		return errors.New("directory nesting exceeds the backup limit")
	}
	for {
		if err := ctx.Err(); err != nil {
			return err
		}
		entries, err := dir.ReadDir(64)
		if errors.Is(err, io.EOF) {
			return nil
		}
		if err != nil {
			return err
		}
		for _, entry := range entries {
			if *remaining == 0 {
				return errors.New("directory has more than 10,000 entries")
			}
			*remaining = *remaining - 1
			name := entry.Name()
			if strings.ContainsAny(name, "\\:") || strings.HasSuffix(name, ".") || strings.HasSuffix(name, " ") {
				return errors.New("directory contains a name that is unsafe to extract")
			}
			if err := archiveEntry(ctx, archive, dir, name, path.Join(prefix, name), depth, remaining, measure); err != nil {
				return err
			}
		}
	}
}

// Inspect a pinned entry before opening it for I/O, so a special node never
// gets opened and a concurrent rename cannot substitute a different entry.
func openBackupEntry(parent int, name string) (*os.File, error) {
	fd, err := unix.Openat2(parent, name, &unix.OpenHow{
		Flags:   unix.O_PATH | unix.O_CLOEXEC,
		Resolve: unix.RESOLVE_BENEATH | unix.RESOLVE_NO_SYMLINKS | unix.RESOLVE_NO_XDEV,
	})
	if err != nil {
		return nil, errors.New("source contains an inaccessible entry, link or mount")
	}
	defer unix.Close(fd)
	var info unix.Stat_t
	if err := unix.Fstat(fd, &info); err != nil {
		return nil, err
	}
	switch info.Mode & unix.S_IFMT {
	case unix.S_IFREG, unix.S_IFDIR:
		return reopenPinned(fd)
	default:
		return nil, errors.New("source contains an unsupported file type")
	}
}

// Only for an inspected O_PATH descriptor held open by the caller.
func reopenPinned(fd int) (*os.File, error) {
	return os.Open(fmt.Sprintf("/proc/self/fd/%d", fd))
}

func archiveEntry(ctx context.Context, archive *tar.Writer, dir *os.File, name, archivePath string, depth int, remaining *int, measure bool) error {
	file, err := openBackupEntry(int(dir.Fd()), name)
	if err != nil {
		return err
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil {
		return err
	}
	if info.Size() > maxSource && !info.IsDir() {
		return errors.New("directory contains a file larger than 1 GiB")
	}

	header, err := tar.FileInfoHeader(info, "")
	if err != nil {
		return err
	}
	header.Name = archivePath
	header.Mode = int64(info.Mode().Perm() & 0777)
	if info.IsDir() {
		header.Name += "/"
	}
	if err := archive.WriteHeader(header); err != nil {
		return err
	}
	if info.IsDir() {
		return archiveEntries(ctx, archive, file, archivePath, depth+1, remaining, measure)
	}
	if measure {
		// Count actual TAR headers and padding without reading file contents.
		var zeros [32 << 10]byte
		for left := info.Size(); left > 0; {
			if err := ctx.Err(); err != nil {
				return err
			}
			chunk := zeros[:min(int64(len(zeros)), left)]
			if _, err := archive.Write(chunk); err != nil {
				return err
			}
			left -= int64(len(chunk))
		}
		return nil
	}
	_, err = io.Copy(archive, &boundedInput{ctx: ctx, reader: file, remaining: info.Size()})
	return err
}
