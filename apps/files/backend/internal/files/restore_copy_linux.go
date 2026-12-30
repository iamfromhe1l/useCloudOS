//go:build linux

package files

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"hash"
	"io"
	"net/http"
	"net/url"
	"os"
	"slices"
	"strings"
	"time"

	"golang.org/x/sys/unix"
)

const maxRestoreCopy = 8 << 20

// The caller supplies a transfer checksum, never authority to write. The
// gateway checks the current write grant on preview and again on creation.
func (s *Service) restoreCopy(w http.ResponseWriter, r *http.Request) {
	if !s.Writable || !slices.Contains(strings.Split(r.Header.Get("X-Usecloud-Permissions"), ","), "storage.shared.read") {
		failure(w, os.ErrPermission)
		return
	}
	q, err := url.ParseQuery(r.URL.RawQuery)
	target, source, mode := q.Get("target"), q.Get("source"), q.Get("mode")
	if err != nil || len(q) != 3 || len(q["target"]) != 1 || len(q["source"]) != 1 || len(q["mode"]) != 1 || (mode != "preview" && mode != "create") || source == target || ValidatePath(source, false) != nil || ValidatePath(target, false) != nil {
		failure(w, ErrPath)
		return
	}
	if r.ContentLength < 0 || r.ContentLength > min(int64(maxRestoreCopy), s.MaxUpload) || mode == "preview" && r.ContentLength != 0 {
		failure(w, unix.EFBIG)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 25*time.Second)
	defer cancel()
	deadline, _ := ctx.Deadline()
	_ = http.NewResponseController(w).SetReadDeadline(deadline)
	if err := s.copyDestination(target, r.ContentLength); err != nil {
		// A Unix HTTP peer can lose an early 409 to a broken pipe while
		// forwarding the POST. Finish only this bounded, authorized transfer
		// before reporting a collision. Never treat a read error as EEXIST.
		if mode == "create" && err == os.ErrExist {
			n, readErr := io.Copy(io.Discard, io.LimitReader(contextReader{ctx, r.Body}, r.ContentLength+1))
			switch {
			case ctx.Err() != nil:
				err = ctx.Err()
			case readErr != nil:
				err = unix.EIO
			case n != r.ContentLength:
				err = unix.EINVAL
			}
		}
		failure(w, err)
		return
	}
	if mode == "preview" {
		jsonResponse(w, 200, map[string]string{"target": target, "source": source})
		return
	}
	expected := r.Header.Get("X-Usecloud-Copy-SHA256")
	if len(expected) != 64 {
		failure(w, unix.EINVAL)
		return
	}
	h := sha256.New()
	io.WriteString(h, "usecloud-copy-v1\x00")
	reader := &checkedCopy{reader: io.LimitReader(r.Body, r.ContentLength+1), sum: h, expected: expected, left: r.ContentLength}
	if err := s.upload(ctx, target, reader); err != nil {
		failure(w, err)
		return
	}
	w.WriteHeader(http.StatusCreated)
}

func (s *Service) copyDestination(target string, size int64) error {
	f, name, err := s.parent(target)
	if err == unix.ENOTDIR {
		return os.ErrPermission
	}
	if err != nil {
		return err
	}
	defer f.Close()
	fd := int(f.Fd())
	var st unix.Stat_t
	if err := unix.Fstatat(fd, name, &st, unix.AT_SYMLINK_NOFOLLOW); err == nil {
		return os.ErrExist
	} else if err != unix.ENOENT {
		return err
	}
	var fs unix.Statfs_t
	if err := unix.Fstatfs(fd, &fs); err != nil {
		return err
	}
	if fs.Flags&unix.ST_RDONLY != 0 {
		return unix.EROFS
	}
	block := fs.Frsize
	if block <= 0 {
		block = fs.Bsize
	}
	if block <= 0 || fs.Bavail <= uint64(size)/uint64(block) {
		return unix.ENOSPC
	}
	return nil
}

// Deliver EOF to the existing atomic uploader only after exact length and
// checksum verification. A short, changed or overlong body drops staging.
type checkedCopy struct {
	reader   io.Reader
	sum      hash.Hash
	expected string
	left     int64
}

func (c *checkedCopy) Read(p []byte) (int, error) {
	n, err := c.reader.Read(p)
	c.left -= int64(n)
	c.sum.Write(p[:n])
	if c.left < 0 || err == io.EOF && (c.left != 0 || hex.EncodeToString(c.sum.Sum(nil)) != c.expected) {
		return 0, unix.EINVAL
	}
	return n, err
}
