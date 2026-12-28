package files

import (
	"archive/zip"
	"bytes"
	"context"
	"errors"
	"io"
	"net/http"
	"os"
	"path"
	"strings"

	"golang.org/x/sys/unix"
)

const (
	folderEntries  = 1024
	folderOverhead = 1 << 20
)

var errChanged = errors.New("archive source changed")
var errUnsafe = errors.New("unsupported archive member")

func (s *Service) folderArchive(ctx context.Context, w http.ResponseWriter, name string, hidden bool) {
	select {
	case s.archiveSlot <- struct{}{}:
		defer func() { <-s.archiveSlot }()
	default:
		failure(w, unix.EBUSY)
		return
	}
	out, totals, err := s.buildFolder(ctx, name, hidden)
	if err != nil {
		if ctx.Err() != nil {
			err = ctx.Err()
		}
		switch err {
		case errChanged:
			jsonResponse(w, 409, map[string]any{"error": map[string]string{"code": "ARCHIVE_CHANGED", "message": "Folder changed during export"}})
		case errUnsafe:
			jsonResponse(w, 422, map[string]any{"error": map[string]string{"code": "ARCHIVE_UNSAFE", "message": "Folder contains unsupported entries or conflicting names"}})
		default:
			failure(w, err)
		}
		return
	}
	sendArchive(ctx, w, out, "folder.zip", totals)
}

// Hold the read lock during assembly only. External writers are not covered:
// the final metadata pass detects observed changes, not an atomic snapshot.
func (s *Service) buildFolder(ctx context.Context, name string, hidden bool) (*bytes.Buffer, *usageTotals, error) {
	if !s.mu.TryRLock() {
		return nil, nil, unix.EBUSY
	}
	defer s.mu.RUnlock()
	if err := ctx.Err(); err != nil {
		return nil, nil, err
	}
	dir, err := s.open(name, unix.O_RDONLY|unix.O_DIRECTORY, 0)
	if err != nil {
		if errors.Is(err, unix.ENOTDIR) {
			err = errUnsafe
		}
		return nil, nil, err
	}
	scan := usageScan{svc: s, hidden: hidden, left: usageEntries, pathBudget: 2 << 20}
	reason := scan.walk(ctx, dir, name, 0)
	dir.Close()
	switch reason {
	case "":
	case "limit":
		return nil, nil, unix.EFBIG
	case "changed":
		return nil, nil, errChanged
	default:
		return nil, nil, errUnsafe
	}
	return encodeFolder(ctx, &scan)
}

// Count the local and central headers, UTF-8 names, Store data descriptors
// and end record before allocating. No ZIP64, extra fields or comments.
func folderNames(scan *usageScan) ([]string, int64, error) {
	if len(scan.stamps) > folderEntries+1 || scan.Bytes > archiveLimit {
		return nil, 0, unix.EFBIG
	}
	root := scan.stamps[0].name
	prefix := strings.TrimSuffix(root, path.Base(root))
	seen := make(map[string]bool)
	names := make([]string, len(scan.stamps))
	overhead := int64(22)
	for i, item := range scan.stamps {
		base := path.Base(item.name)
		folded, err := archiveNameKey(base)
		key := path.Dir(item.name) + "/" + folded
		stem, _, _ := strings.Cut(base, ".")
		stem = strings.TrimSpace(stem)
		if err != nil || seen[key] || strings.EqualFold(stem, "CONIN$") || strings.EqualFold(stem, "CONOUT$") {
			return nil, 0, errUnsafe
		}
		seen[key] = true
		member := strings.TrimPrefix(item.name, prefix)
		if item.directory {
			member += "/"
		} else {
			overhead += 16
		}
		overhead += 76 + 2*int64(len(member))
		if overhead > folderOverhead {
			return nil, 0, unix.EFBIG
		}
		names[i] = member
	}
	return names, scan.Bytes + overhead, nil
}

func encodeFolder(ctx context.Context, scan *usageScan) (*bytes.Buffer, *usageTotals, error) {
	names, size, err := folderNames(scan)
	if err != nil {
		return nil, nil, err
	}
	out := bytes.NewBuffer(make([]byte, 0, size))
	writer := zip.NewWriter(out)
	for i, item := range scan.stamps {
		if err := ctx.Err(); err != nil {
			return nil, nil, err
		}
		member, err := writer.CreateHeader(&zip.FileHeader{Name: names[i], Method: zip.Store, ModifiedDate: 33})
		if err != nil {
			return nil, nil, err
		}
		if !item.directory {
			if err := scan.svc.copyMember(ctx, item, member); err != nil {
				return nil, nil, err
			}
		}
	}
	if err := writer.Close(); err != nil {
		return nil, nil, err
	}
	if int64(out.Len()) != size {
		return nil, nil, unix.EFBIG
	}
	if scan.recheck(ctx) != "" {
		return nil, nil, errChanged
	}
	return out, &scan.usageTotals, nil
}

func (s *Service) copyMember(ctx context.Context, item usageStamp, w io.Writer) error {
	// Recheck with O_PATH before opening for content, then verify the actual
	// readable descriptor before copying even one byte.
	probe, err := s.open(item.name, unix.O_PATH, 0)
	if err != nil {
		return errChanged
	}
	valid := matchesMember(probe, item)
	probe.Close()
	if !valid {
		return errChanged
	}
	f, err := s.Download(item.name)
	if err != nil {
		return errChanged
	}
	defer f.Close()
	if !matchesMember(f, item) {
		return errChanged
	}
	n, err := io.Copy(w, io.LimitReader(contextReader{ctx, f}, item.size))
	if err != nil || n != item.size || !matchesMember(f, item) {
		return errChanged
	}
	return nil
}

func matchesMember(f *os.File, item usageStamp) bool {
	current, err := stamp(f, item.name)
	return err == nil && current == item
}
