//go:build linux

package files

import (
	"context"
	"os"
	"path"
	"strings"

	"golang.org/x/sys/unix"
)

func (s *Service) Copy(ctx context.Context, source, name string) error {
	if strings.Contains(name, "/") || ValidatePath(name, false) != nil {
		return ErrPath
	}
	return s.copyRegular(ctx, source, path.Join(path.Dir(source), name))
}

// CopyTo keeps the source basename and never creates missing parents.
func (s *Service) CopyTo(ctx context.Context, source, folder string) error {
	if ValidatePath(folder, true) != nil || path.Dir(source) == path.Clean(folder) {
		return ErrPath
	}
	return s.copyRegular(ctx, source, path.Join(folder, path.Base(source)))
}

func (s *Service) copyRegular(ctx context.Context, source, target string) error {
	if !s.Writable {
		return os.ErrPermission
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	if err := ValidatePath(source, false); err != nil {
		return err
	}
	if err := ValidatePath(target, false); err != nil {
		return err
	}
	if target == source {
		return unix.EEXIST
	}
	f, err := s.Download(source)
	if err != nil {
		return err
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil {
		return err
	}
	if info.Size() > s.MaxUpload {
		return unix.EFBIG
	}
	return s.upload(ctx, target, f)
}
