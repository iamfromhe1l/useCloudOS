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
	if !s.Writable {
		return os.ErrPermission
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	if err := ValidatePath(source, false); err != nil {
		return err
	}
	if strings.Contains(name, "/") {
		return ErrPath
	}
	if err := ValidatePath(name, false); err != nil {
		return err
	}
	target := path.Join(path.Dir(source), name)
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
