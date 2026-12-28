//go:build linux

package files

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json"
	"hash/crc32"
	"io"
	"net/http"
	"path"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"golang.org/x/sys/unix"
	"golang.org/x/text/cases"
	"golang.org/x/text/unicode/norm"
)

const archiveLimit = 32 << 20
const archiveRequestLimit = 64 << 10

type archiveItem struct {
	Path string `json:"path"`
	Size *int64 `json:"size"`
}

var reservedName = regexp.MustCompile(`(?i)^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])$`)

func archiveSize(items []archiveItem) (int64, error) {
	if len(items) == 0 || len(items) > 10 {
		return 0, ErrPath
	}
	var total int64
	names := make(map[string]bool)
	for _, item := range items {
		if ValidatePath(item.Path, false) != nil || strings.ContainsRune(item.Path, utf8.RuneError) || item.Size == nil || *item.Size < 0 {
			return 0, ErrPath
		}
		name := path.Base(item.Path)
		stem, _, _ := strings.Cut(name, ".")
		key := cases.Fold().String(norm.NFC.String(name))
		if names[key] || strings.ContainsAny(name, "<>:\"|?*") || strings.ContainsFunc(name, unicode.IsControl) || strings.TrimRight(name, ". ") != name || reservedName.MatchString(strings.TrimSpace(stem)) {
			return 0, ErrPath
		}
		names[key] = true
		if *item.Size > archiveLimit-total {
			return 0, unix.EFBIG
		}
		total += *item.Size
	}
	return total, nil
}

func (s *Service) addMember(ctx context.Context, writer *zip.Writer, item archiveItem) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	f, err := s.Download(item.Path)
	if err != nil {
		return err
	}
	defer f.Close()
	before, err := f.Stat()
	if err != nil || before.Size() != *item.Size {
		return unix.EINVAL
	}
	member, err := writer.CreateHeader(&zip.FileHeader{Name: path.Base(item.Path), Method: zip.Store, ModifiedDate: 33})
	if err != nil {
		return err
	}
	n, err := io.Copy(member, io.LimitReader(contextReader{ctx, f}, *item.Size+1))
	if err != nil {
		return err
	}
	after, err := f.Stat()
	if err != nil || n != *item.Size || after.Size() != n || !after.ModTime().Equal(before.ModTime()) {
		return unix.EINVAL
	}
	return ctx.Err()
}

func (s *Service) archive(w http.ResponseWriter, r *http.Request) {
	deadline := time.Now().Add(30 * time.Second)
	control := http.NewResponseController(w)
	_ = control.SetReadDeadline(deadline)
	ctx, cancel := context.WithDeadline(r.Context(), deadline)
	defer cancel()
	var input struct {
		Files []archiveItem `json:"files"`
	}
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, archiveRequestLimit))
	decoder.DisallowUnknownFields()
	if decoder.Decode(&input) != nil || decoder.Decode(new(any)) != io.EOF {
		failure(w, ErrPath)
		return
	}
	if err := ctx.Err(); err != nil {
		failure(w, err)
		return
	}
	total, err := archiveSize(input.Files)
	if err != nil {
		failure(w, err)
		return
	}
	select {
	case s.archiveSlot <- struct{}{}:
		defer func() { <-s.archiveSlot }()
	default:
		failure(w, unix.EBUSY)
		return
	}
	// Store only. Ten flat 255-byte names plus ZIP headers fit in 8 KiB.
	// Keep the slot until delivery finishes and never expose a partial build.
	var out bytes.Buffer
	out.Grow(int(total) + 8192)
	writer := zip.NewWriter(&out)
	for _, item := range input.Files {
		if err := s.addMember(ctx, writer, item); err != nil {
			failure(w, err)
			return
		}
	}
	if err := writer.Close(); err != nil {
		failure(w, err)
		return
	}
	checksum := crc32.ChecksumIEEE(out.Bytes())
	if err := ctx.Err(); err != nil {
		failure(w, err)
		return
	}
	_ = control.SetWriteDeadline(time.Now().Add(25 * time.Second))
	h := w.Header()
	h.Set("Content-Type", "application/zip")
	h.Set("Content-Disposition", `attachment; filename="files-selection.zip"`)
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Content-Security-Policy", "sandbox; default-src 'none'")
	h.Set("Content-Length", strconv.Itoa(out.Len()))
	h.Set("X-Archive-CRC32", strconv.FormatUint(uint64(checksum), 10))
	_, _ = out.WriteTo(w)
}
