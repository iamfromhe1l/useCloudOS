//go:build linux

package main

import (
	"bytes"
	"context"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"golang.org/x/sys/unix"
)

func TestArchiveSizeMatchesStagedTAR(t *testing.T) {
	s := newFixture(t)
	folder := filepath.Join(s.root, "folder")
	if err := os.MkdirAll(filepath.Join(folder, "nested"), 0700); err != nil {
		t.Fatal(err)
	}
	file := filepath.Join(folder, "nested", strings.Repeat("n", 110))
	if err := os.WriteFile(file, make([]byte, 513), 0600); err != nil {
		t.Fatal(err)
	}
	source, err := s.openSource("folder", directorySource)
	if err != nil {
		t.Fatal(err)
	}
	defer source.Close()
	expected, err := archiveDirectorySize(context.Background(), source)
	if err != nil {
		t.Fatal(err)
	}
	var actual bytes.Buffer
	if err := archiveDirectory(context.Background(), &actual, source); err != nil {
		t.Fatal(err)
	}
	if expected != int64(actual.Len()) {
		t.Fatalf("TAR estimate %d, actual %d", expected, actual.Len())
	}
}

func TestSpaceErrorClassificationDoesNotExposeResticOutput(t *testing.T) {
	for _, message := range []string{
		"write /private/repository/data/a: no space left on device",
		"write /private/repository/data/a: disk quota exceeded",
	} {
		var diagnostics resticDiagnostic
		if _, err := diagnostics.Write([]byte(message)); err != nil {
			t.Fatal(err)
		}
		if actual := diagnostics.classify(errors.New("exit status 1")); actual != errRepositorySpace {
			t.Fatalf("expected a safe capacity diagnosis")
		}
	}
	wrapped := &os.PathError{Op: "write", Path: "/private/staging", Err: unix.EDQUOT}
	if actual := asCapacityError(wrapped, errStagingSpace); actual != errStagingSpace {
		t.Fatalf("wrapped quota failure was not classified")
	}
}

func TestBackupAndRestoreOnSmallFilesystems(t *testing.T) {
	s := newFixture(t)
	stage, media := os.Getenv("USECLOUD_TEST_STAGE"), os.Getenv("USECLOUD_TEST_MEDIA")
	if stage == "" || media == "" || s.engine == "" {
		t.Skip("requires an 8 MiB staging mount, a separate 4 MiB repository mount and Restic")
	}
	var err error
	s.data, err = os.MkdirTemp(stage, "backup-test-")
	if err != nil {
		t.Fatal(err)
	}
	defer os.RemoveAll(s.data)
	s.mediaPath = media

	createSource := func(name string, size int64) {
		t.Helper()
		f, err := os.Create(filepath.Join(s.root, name))
		if err != nil {
			t.Fatal(err)
		}
		if err := f.Truncate(size); err != nil {
			f.Close()
			t.Fatal(err)
		}
		if err := f.Close(); err != nil {
			t.Fatal(err)
		}
	}
	createSource("big", 9<<20)
	createSource("medium", 5<<20)
	createSource("small", 512<<10)

	ctx := context.Background()
	if _, err := s.backup(ctx, "big", "file", nil, false); !errors.Is(err, errStagingSpace) {
		t.Fatalf("oversize source returned %v", err)
	}
	if _, err := s.backup(ctx, "medium", "file", nil, false); !errors.Is(err, errRepositorySpace) {
		t.Fatalf("shared staging and repository budget returned %v", err)
	}
	if _, err := os.Stat(filepath.Join(s.data, "repository")); !os.IsNotExist(err) {
		t.Fatal("preflight initialized a repository")
	}

	if err := s.reserveMedia(state{Source: "small", SourceKind: "file", Destination: "media"}); err != nil {
		t.Fatal(err)
	}
	mediaID := s.state.MediaID
	defer os.RemoveAll(filepath.Join(media, mediaID))
	repository, err := s.openRepository(mediaID)
	if err != nil {
		t.Fatal(err)
	}
	defer repository.Close()
	if _, err := s.backup(ctx, "medium", "file", repository, false); !errors.Is(err, errRepositorySpace) {
		t.Fatalf("separate repository budget returned %v", err)
	}
	receipt, err := s.backup(ctx, "small", "file", repository, false)
	point := receipt.ID
	if err != nil {
		t.Fatal(err)
	}
	s.state.Jobs = []job{{Snapshot: point, Status: "succeeded"}}
	if _, err := os.Stat(filepath.Join(s.data, "repository")); !os.IsNotExist(err) {
		t.Fatal("external plan fell back to a local repository")
	}

	space, err := s.stagingSpace()
	if err != nil {
		t.Fatal(err)
	}
	filler, err := os.CreateTemp(s.data, "test-filler-")
	if err != nil {
		t.Fatal(err)
	}
	defer filler.Close()
	if err := unix.Fallocate(int(filler.Fd()), 0, 0, int64(space.blocks*space.blockBytes)-(96<<10)); err != nil {
		t.Fatal(err)
	}
	download := "/restore?snapshot=" + point
	checkInsufficient := func() {
		t.Helper()
		response := serveBackup(s.handler(), "GET", download, "")
		if response.Code != http.StatusInsufficientStorage ||
			!strings.Contains(response.Body.String(), errStagingSpace.Error()) ||
			response.Header().Get("Content-Disposition") != "" {
			t.Fatalf("no-space restore sent %d, %q", response.Code, response.Body)
		}
	}
	checkInsufficient()

	// Force an actual ENOSPC write after preflight accepts the stated size.
	// The test double emits more data than it reported, as an independent
	// writer taking the remaining space would do to a successful preflight.
	realEngine := s.engine
	s.engine = filepath.Join(t.TempDir(), "restic-test")
	if err := os.WriteFile(s.engine, []byte(`#!/bin/sh
case "$6" in
ls) printf '%s\n' '{"message_type":"node","type":"file","path":"/protected-file","size":1}' ;;
dump) head -c 1048576 /dev/zero ;;
esac
`), 0700); err != nil {
		t.Fatal(err)
	}
	checkInsufficient()
	s.engine = realEngine
	if err := os.Remove(filler.Name()); err != nil {
		t.Fatal(err)
	}
	if err := filler.Close(); err != nil {
		t.Fatal(err)
	}
	response := serveBackup(s.handler(), "GET", download, "")
	if response.Code != 200 || response.Body.Len() != 512<<10 {
		t.Fatalf("restore after freeing staging returned %d and %d bytes", response.Code, response.Body.Len())
	}
}
