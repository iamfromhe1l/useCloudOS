//go:build linux

package main

import (
	"crypto/rand"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"golang.org/x/sys/unix"
)

var errMediaUnavailable = errors.New("backup drive is unavailable. Reconnect the configured drive and try again")

func (s *service) openMedia() (*os.File, error) {
	if !filepath.IsAbs(s.mediaPath) || filepath.Clean(s.mediaPath) != s.mediaPath || s.mediaPath == "/" {
		return nil, errMediaUnavailable
	}
	for _, protected := range []string{s.root, s.data} {
		relative, err := filepath.Rel(protected, s.mediaPath)
		if err != nil || filepath.IsLocal(relative) {
			return nil, errMediaUnavailable
		}
	}
	root, err := unix.Open("/", unix.O_PATH|unix.O_DIRECTORY|unix.O_CLOEXEC, 0)
	if err != nil {
		return nil, errMediaUnavailable
	}
	defer unix.Close(root)
	fd, err := unix.Openat2(root, strings.TrimPrefix(s.mediaPath, "/"), &unix.OpenHow{
		Flags:   unix.O_RDONLY | unix.O_DIRECTORY | unix.O_CLOEXEC,
		Resolve: unix.RESOLVE_BENEATH | unix.RESOLVE_NO_SYMLINKS,
	})
	if err != nil {
		return nil, errMediaUnavailable
	}
	file := os.NewFile(uintptr(fd), "backup drive")
	var mounted unix.Stat_t
	if err := unix.Fstat(fd, &mounted); err != nil {
		file.Close()
		return nil, errMediaUnavailable
	}
	// A missing mount must never fall through to an ordinary directory on the
	// app data or shared filesystem, including a bind alias of either one.
	for _, protected := range []string{s.root, s.data, filepath.Dir(s.mediaPath)} {
		var info unix.Stat_t
		if err := unix.Stat(protected, &info); err != nil || mounted.Dev == info.Dev {
			file.Close()
			return nil, errMediaUnavailable
		}
	}
	return file, nil
}

func (s *service) reserveMedia(next state) error {
	root, err := s.openMedia()
	if err != nil {
		return err
	}
	defer root.Close()
	next.MediaID = "usecloud-" + rand.Text()
	if err := unix.Mkdirat(int(root.Fd()), next.MediaID, 0700); err != nil {
		if isCapacityError(err) {
			return errRepositorySpace
		}
		return errors.New("backup drive is not writable by Backup")
	}
	if err := s.save(next); err != nil {
		_ = unix.Unlinkat(int(root.Fd()), next.MediaID, unix.AT_REMOVEDIR)
		if isCapacityError(err) {
			return errStagingSpace
		}
		return errors.New("could not save the backup plan")
	}
	return nil
}

func (s *service) openRepository(mediaID string) (*os.File, error) {
	if mediaID == "" {
		return nil, nil
	}
	if !filepath.IsLocal(mediaID) || filepath.Base(mediaID) != mediaID || !strings.HasPrefix(mediaID, "usecloud-") {
		return nil, errMediaUnavailable
	}
	root, err := s.openMedia()
	if err != nil {
		return nil, err
	}
	defer root.Close()
	fd, err := unix.Openat2(int(root.Fd()), mediaID, &unix.OpenHow{
		Flags:   unix.O_RDONLY | unix.O_DIRECTORY | unix.O_CLOEXEC,
		Resolve: unix.RESOLVE_BENEATH | unix.RESOLVE_NO_SYMLINKS | unix.RESOLVE_NO_XDEV,
	})
	if err != nil {
		return nil, errMediaUnavailable
	}
	return os.NewFile(uintptr(fd), "backup repository"), nil
}

func (s *service) repositoryConfig(media *os.File) string {
	if media != nil {
		return fmt.Sprintf("/proc/self/fd/%d/config", media.Fd())
	}
	return filepath.Join(s.data, "repository", "config")
}
