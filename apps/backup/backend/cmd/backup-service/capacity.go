//go:build linux

package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"golang.org/x/sys/unix"
)

var (
	errSnapshotTooLarge = errors.New("stored snapshot exceeds size limit")
	errStagingSpace     = errors.New("not enough space in Backup app storage. Free space there or choose a smaller source or restore point")
	errRepositorySpace  = errors.New("not enough space in the backup repository. Free space on the selected destination and retry")
)

const repositoryWriteAllowance = 64 << 10

type filesystemSpace struct {
	device     uint64
	blocks     uint64
	blockBytes uint64
}

func availableSpace(dir *os.File) (filesystemSpace, error) {
	var stat unix.Stat_t
	if err := unix.Fstat(int(dir.Fd()), &stat); err != nil {
		return filesystemSpace{}, err
	}
	var fs unix.Statfs_t
	if err := unix.Fstatfs(int(dir.Fd()), &fs); err != nil {
		return filesystemSpace{}, err
	}
	blockBytes := fs.Frsize
	if blockBytes <= 0 {
		blockBytes = fs.Bsize
	}
	if blockBytes <= 0 {
		return filesystemSpace{}, errors.New("could not determine filesystem capacity")
	}
	return filesystemSpace{uint64(stat.Dev), fs.Bavail, uint64(blockBytes)}, nil
}

func (s filesystemSpace) fits(size int64) bool {
	blocks := (uint64(size) + s.blockBytes - 1) / s.blockBytes
	return blocks <= s.blocks
}

func (s *service) stagingSpace() (filesystemSpace, error) {
	dir, err := os.Open(s.data)
	if err != nil {
		return filesystemSpace{}, err
	}
	defer dir.Close()
	return availableSpace(dir)
}

func (s *service) repositorySpace(media *os.File) (filesystemSpace, error) {
	if media != nil {
		return availableSpace(media)
	}
	dir, err := os.Open(filepath.Join(s.data, "repository"))
	if os.IsNotExist(err) {
		return s.stagingSpace()
	}
	if err != nil {
		return filesystemSpace{}, err
	}
	defer dir.Close()
	return availableSpace(dir)
}

func (s *service) checkBackupSpace(media *os.File, size int64) error {
	staging, err := s.stagingSpace()
	if err != nil {
		return err
	}
	if !staging.fits(size) {
		return errStagingSpace
	}
	repository, err := s.repositorySpace(media)
	if err != nil {
		return err
	}
	repositoryNeed := size + repositoryWriteAllowance
	if staging.device == repository.device {
		repositoryNeed += size
	}
	if !repository.fits(repositoryNeed) {
		return errRepositorySpace
	}
	return nil
}

func (s *service) checkRestoreSpace(size int64) error {
	space, err := s.stagingSpace()
	if err != nil {
		return err
	}
	if !space.fits(size) {
		return errStagingSpace
	}
	return nil
}

func isCapacityError(err error) bool {
	return errors.Is(err, unix.ENOSPC) || errors.Is(err, unix.EDQUOT) ||
		errors.Is(err, errStagingSpace) || errors.Is(err, errRepositorySpace)
}

func asCapacityError(err, location error) error {
	if errors.Is(err, unix.ENOSPC) || errors.Is(err, unix.EDQUOT) {
		return location
	}
	return err
}

// Retain a bounded prefix of Restic diagnostics for classification only.
type resticDiagnostic struct{ buffer bytes.Buffer }

func (d *resticDiagnostic) Write(p []byte) (int, error) {
	if remain := (16 << 10) - d.buffer.Len(); remain > 0 {
		_, _ = d.buffer.Write(p[:min(len(p), remain)])
	}
	return len(p), nil
}

func isResticSpaceError(message string) bool {
	message = strings.ToLower(message)
	return strings.Contains(message, "no space left on device") || strings.Contains(message, "disk quota exceeded")
}

func (d *resticDiagnostic) classify(err error) error {
	if err != nil && isResticSpaceError(d.buffer.String()) {
		return errRepositorySpace
	}
	return err
}

func (s *service) snapshotSize(ctx context.Context, media *os.File, snapshot, storedPath string, trial bool) (int64, error) {
	args := []string{"ls", "--json", snapshot, storedPath}
	if trial {
		args = append(args, "--no-lock")
	}
	cmd := s.command(ctx, media, args...)
	var diagnostics resticDiagnostic
	cmd.Stderr = &diagnostics
	output, err := cmd.StdoutPipe()
	if err != nil {
		return 0, err
	}
	if err := cmd.Start(); err != nil {
		return 0, err
	}
	// Restic reports one descriptor and one stored file. Limit both bytes and
	// processing even if a damaged repository contains unexpected entries.
	reader := &io.LimitedReader{R: output, N: 64 << 10}
	scanner := bufio.NewScanner(reader)
	var size *int64
	for scanner.Scan() {
		var node struct {
			MessageType string `json:"message_type"`
			Type        string `json:"type"`
			Path        string `json:"path"`
			Size        *int64 `json:"size"`
		}
		if json.Unmarshal(scanner.Bytes(), &node) == nil &&
			node.MessageType == "node" && node.Type == "file" && node.Path == storedPath {
			size = node.Size
		}
	}
	if scanner.Err() != nil || reader.N == 0 {
		_ = cmd.Process.Kill()
	}
	if err := cmd.Wait(); err != nil {
		return 0, diagnostics.classify(err)
	}
	if scanner.Err() != nil || reader.N == 0 || size == nil || *size < 0 {
		return 0, errors.New("could not determine the stored snapshot size")
	}
	if *size > maxSource {
		return 0, errSnapshotTooLarge
	}
	return *size, nil
}

func restoreFailure(err error, fallback string) (int, error) {
	switch {
	case errors.Is(err, errStagingSpace):
		return http.StatusInsufficientStorage, errStagingSpace
	case errors.Is(err, errRepositorySpace):
		return http.StatusInsufficientStorage, errRepositorySpace
	default:
		return http.StatusInternalServerError, errors.New(fallback)
	}
}
