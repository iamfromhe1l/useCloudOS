//go:build linux

package files

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json/jsontext"
	"encoding/json/v2"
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

func archiveNameKey(name string) (string, error) {
	stem, _, _ := strings.Cut(name, ".")
	if strings.ContainsRune(name, utf8.RuneError) || strings.ContainsAny(name, "<>:\"|?*") || strings.ContainsFunc(name, unicode.IsControl) || strings.TrimRight(name, ". ") != name || reservedName.MatchString(strings.TrimSpace(stem)) {
		return "", ErrPath
	}
	return cases.Fold().String(norm.NFC.String(name)), nil
}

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
		key, err := archiveNameKey(name)
		if err != nil || names[key] {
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
	var envelope map[string]jsontext.Value
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, archiveRequestLimit))
	if err != nil || json.Unmarshal(body, &envelope) != nil || len(envelope) != 1 {
		failure(w, ErrPath)
		return
	}
	if raw, ok := envelope["folder"]; ok {
		var folder struct {
			Path   string `json:"path"`
			Hidden *bool  `json:"hidden"`
		}
		if r.URL.RawQuery != "" || json.Unmarshal(raw, &folder, json.RejectUnknownMembers(true)) != nil || folder.Hidden == nil || ValidatePath(folder.Path, false) != nil || (!*folder.Hidden && strings.Contains("/"+folder.Path, "/.")) {
			failure(w, ErrPath)
			return
		}
		s.folderArchive(ctx, w, folder.Path, *folder.Hidden)
		return
	}
	var files []archiveItem
	if json.Unmarshal(envelope["files"], &files, json.RejectUnknownMembers(true)) != nil {
		failure(w, ErrPath)
		return
	}
	if err := ctx.Err(); err != nil {
		failure(w, err)
		return
	}
	total, err := archiveSize(files)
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
	for _, item := range files {
		if err := s.addMember(ctx, writer, item); err != nil {
			failure(w, err)
			return
		}
	}
	if err := writer.Close(); err != nil {
		failure(w, err)
		return
	}
	sendArchive(ctx, w, &out, "files-selection.zip", nil)
}

func sendArchive(ctx context.Context, w http.ResponseWriter, out *bytes.Buffer, filename string, totals *usageTotals) {
	checksum := crc32.ChecksumIEEE(out.Bytes())
	if err := ctx.Err(); err != nil {
		failure(w, err)
		return
	}
	_ = http.NewResponseController(w).SetWriteDeadline(time.Now().Add(25 * time.Second))
	h := w.Header()
	if totals != nil {
		h.Set("X-Archive-Files", strconv.Itoa(totals.Files))
		h.Set("X-Archive-Folders", strconv.Itoa(totals.Folders))
		h.Set("X-Archive-Bytes", strconv.FormatInt(totals.Bytes, 10))
	}
	h.Set("Content-Type", "application/zip")
	h.Set("Content-Disposition", `attachment; filename="`+filename+`"`)
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Content-Security-Policy", "sandbox; default-src 'none'")
	h.Set("Content-Length", strconv.Itoa(out.Len()))
	h.Set("X-Archive-CRC32", strconv.FormatUint(uint64(checksum), 10))
	_, _ = out.WriteTo(w)
}
