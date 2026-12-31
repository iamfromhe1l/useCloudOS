//go:build linux

package main

import (
	"archive/tar"
	"bytes"
	"context"
	"encoding/hex"
	"errors"
	"io"
	"net/http"
	"net/url"
	"os"
	"path"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

const (
	subtreeInternal = "/internal/restore-subtree-v1"
	subtreeEntries  = 256
	subtreeNames    = 64 << 10
	subtreeOutput   = 9 << 20
	subtreeIndex    = 4 << 20
)

var errSubtreeLimit = errors.New("folder exceeds archive limits")

// Only the dedicated, reauthorizing gateway can route to this private path.
// The response is fully staged before it reaches that gateway.
func (s *service) restoreSubtree(w http.ResponseWriter, r *http.Request) {
	if len(r.URL.RawQuery) > maxSelectionQuery || strings.Count(r.URL.RawQuery, "&") != 6 {
		http.Error(w, "Invalid subtree request.", 400)
		return
	}
	q, err := url.ParseQuery(r.URL.RawQuery)
	if err != nil || !s.validSubtree(r, q) {
		http.Error(w, "Invalid subtree request.", 400)
		return
	}
	users := r.Header.Values("X-Usecloud-User")
	if len(users) != 1 || strings.TrimSpace(users[0]) == "" || strings.ContainsAny(users[0], ",\r\n") || !comparisonAllowed(r) {
		http.Error(w, "Folder download permissions required.", 403)
		return
	}
	if !s.limits.download.acquire() {
		http.Error(w, "A download is already in progress.", 409)
		return
	}
	defer s.limits.download.release()
	ctx, cancel := context.WithTimeout(r.Context(), 35*time.Second)
	defer cancel()
	f, _, status, err := s.prepareRestore(ctx, q.Get("snapshot"), true, nil, false, q.Get("source"), q)
	if err != nil {
		if !comparisonCancelled(ctx, w) {
			http.Error(w, "Folder download unavailable.", status)
		}
		return
	}
	defer f.Close()
	s.sendSubtree(ctx, w, q, f)
}

// file=. rejects on legacy services and also rejects if subtree is stripped.
func (s *service) validSubtree(r *http.Request, q url.Values) bool {
	return s.validFolderSelection(r, q, subtreeInternal, "subtree", 7)
}
func (s *service) validFolderSelection(r *http.Request, q url.Values, route, field string, count int) bool {
	id := s.id
	if id == "" {
		id = legacyPlanID
	}
	if r.Method != "GET" || r.URL.EscapedPath() != route || r.ContentLength != 0 ||
		len(r.TransferEncoding) != 0 || len(r.Trailer) != 0 ||
		len(q) != count || q.Get("pick") != "." || q.Get("file") != "." || q.Get("plan") != id {
		return false
	}
	for _, h := range []string{"Range", "If-Range", "If-None-Match", "If-Match", "If-Modified-Since", "If-Unmodified-Since", "Upgrade", "Expect"} {
		if len(r.Header.Values(h)) != 0 {
			return false
		}
	}
	for _, key := range []string{"plan", "snapshot", "source", "revision", "file", "pick", field} {
		v := q.Get(key)
		if len(q[key]) != 1 || v == "" || !utf8.ValidString(v) || strings.IndexFunc(v, unicode.IsControl) >= 0 {
			return false
		}
	}
	rev := q.Get("revision")
	_, err := hex.DecodeString(rev)
	return err == nil && len(rev) == 64 && strings.ToLower(rev) == rev && comparisonPath(q.Get("source")) &&
		safeTreePath(q.Get(field)) && strings.Count(q.Get(field), "/") < maxArchiveDepth-1
}

func safeTreePath(name string) bool {
	if !validSnapshotPath(name) || strings.IndexFunc(name, unicode.IsControl) >= 0 {
		return false
	}
	for part := range strings.SplitSeq(name, "/") {
		if len(part) > 255 || strings.HasSuffix(part, ".") || strings.HasSuffix(part, " ") {
			return false
		}
	}
	return true
}

// Canonical representative of each Unicode simple-fold cycle, including K/K.
func treeFold(r rune) rune {
	smallest := r
	for next := unicode.SimpleFold(r); next != r; next = unicode.SimpleFold(next) {
		if next < smallest {
			smallest = next
		}
	}
	return smallest
}

func subtreeHeader(h *tar.Header) error {
	if h.Linkname != "" || h.Format != tar.FormatUSTAR && h.Format != tar.FormatPAX {
		return errInvalidArchive
	}
	for k := range h.PAXRecords {
		switch k {
		case "path", "mtime", "atime", "ctime", "uid", "gid", "uname", "gname":
		default:
			return errInvalidArchive
		}
	}
	return nil
}

// tar.Reader.Next hides local PAX headers and skips their padding. Walk the
// physical layout with ReadAt before producing any output. The trial pass
// already checked checksums, PAX syntax and the logical directory tree.
func checkSubtreeFrames(ctx context.Context, f *os.File) error {
	const block = 512
	info, err := f.Stat()
	if err != nil || info.Size() > maxSource || info.Size()%block != 0 {
		return errInvalidArchive
	}
	var header, zero [block]byte
	pending := false
	var off int64
	for records := 0; records <= 2*maxArchiveEntries; records++ {
		if err := ctx.Err(); err != nil {
			return err
		}
		if _, err := f.ReadAt(header[:], off); err != nil {
			return errInvalidArchive
		}
		off += block
		if header == zero {
			if pending || info.Size()-off != block {
				return errInvalidArchive
			}
			if _, err := f.ReadAt(header[:], off); err != nil || header != zero {
				return errInvalidArchive
			}
			return nil
		}

		// Backup emits ordinary octal sizes. Bound before advancing, including
		// for metadata, and never use a logical PAX size override here.
		size, err := strconv.ParseUint(strings.TrimRight(string(header[124:136]), "\x00 "), 8, 31)
		if err != nil || int64(size) > info.Size()-off {
			return errInvalidArchive
		}
		switch header[156] {
		case tar.TypeXHeader:
			if pending || size == 0 || size > subtreeNames {
				return errInvalidArchive
			}
			pending = true
		case tar.TypeReg, tar.TypeDir:
			if header[156] == tar.TypeDir && size != 0 {
				return errInvalidArchive
			}
			pending = false
		default:
			return errInvalidArchive
		}
		off += int64(size)
		if pad := (block - off%block) % block; pad != 0 {
			var padding [block]byte
			if _, err := f.ReadAt(padding[:pad], off); err != nil || padding != zero {
				return errInvalidArchive
			}
			off += pad
		}
	}
	return errInvalidArchive
}

// prepareRestore with entryQuery has verified the complete snapshot digest,
// trial framing and directory index. Only re-encode safe metadata. Scan through
// the end even after finding the last selected child to reject aliases.
func subtreeArchive(ctx context.Context, f *os.File, folder string) ([]byte, error) {
	var out bytes.Buffer
	tw := tar.NewWriter(&limitedStage{Writer: &out, remaining: subtreeOutput})
	err := walkSubtree(ctx, f, folder, func(h *tar.Header, offset int64) error {
		if err := tw.WriteHeader(h); err != nil {
			return errInvalidArchive
		}
		if h.Typeflag == tar.TypeReg {
			_, err := io.CopyN(tw, &boundedInput{ctx: ctx, reader: io.NewSectionReader(f, offset, h.Size), remaining: h.Size}, h.Size)
			return err
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	if err := tw.Close(); err != nil {
		return nil, err
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	return out.Bytes(), nil
}

// visit receives only validated selected headers and offsets. The planning
// visitor never opens a payload reader or builds an output archive.
func walkSubtree(ctx context.Context, f *os.File, folder string, visit func(*tar.Header, int64) error) error {
	if !safeTreePath(folder) {
		return errInvalidArchive
	}
	if err := checkSubtreeFrames(ctx, f); err != nil {
		return err
	}
	left := int64(maxSelectionBytes)
	entries, names, index := subtreeEntries, subtreeNames, subtreeIndex
	found := false
	seen := make(map[string]bool)
	selectedDirs := map[string]bool{}
	err := scanSnapshotChecked(ctx, f, subtreeHeader, func(name string, entry snapshotEntry, offset int64) error {
		index -= len(name)
		if index < 0 {
			return errSubtreeLimit
		}
		if !safeTreePath(name) {
			return errInvalidArchive
		}
		key := strings.Map(treeFold, name)
		if seen[key] {
			return errInvalidArchive
		}
		seen[key] = true
		if name == folder {
			if !entry.Directory {
				return errInvalidArchive
			}
			found = true
		} else if !strings.HasPrefix(name, folder+"/") {
			return nil
		}
		if name != folder && !selectedDirs[path.Dir(name)] {
			return errInvalidArchive
		}
		h := &tar.Header{Name: name, Typeflag: tar.TypeReg, Size: entry.Size, Mode: 0600, Format: tar.FormatPAX}
		if entry.Directory {
			selectedDirs[name] = true
			h.Typeflag = tar.TypeDir
			h.Mode = 0700
			h.Name += "/"
		}
		names -= len(h.Name)
		if entries == 0 || names < 0 || entry.Size > left {
			return errSubtreeLimit
		}
		entries--
		left -= entry.Size
		return visit(h, offset)
	})
	if err != nil {
		return err
	}
	if !found {
		return errArchiveMissing
	}
	return ctx.Err()
}

func (s *service) sendSubtree(ctx context.Context, w http.ResponseWriter, q url.Values, f *os.File) {
	data, err := subtreeArchive(ctx, f, q.Get("subtree"))
	if deadline, ok := ctx.Deadline(); ok {
		_ = http.NewResponseController(w).SetWriteDeadline(deadline)
	}
	headers := w.Header()
	s.mu.Lock()
	current := s.currentEntryCopy(q)
	s.mu.Unlock()
	switch {
	case comparisonCancelled(ctx, w):
		return
	case !current:
		http.Error(w, "Snapshot selection is stale.", 409)
	case errors.Is(err, errArchiveMissing):
		http.Error(w, "Folder not found.", 404)
	case errors.Is(err, errSubtreeLimit):
		http.Error(w, "Folder exceeds archive limits.", 413)
	case err != nil:
		http.Error(w, "Invalid folder archive.", 422)
	default:
		headers.Set("Content-Type", "application/x-tar")
		headers.Set("Content-Disposition", "attachment; filename=snapshot-folder.tar")
		headers.Set("Cache-Control", "no-store")
		headers.Set("X-Content-Type-Options", "nosniff")
		headers.Set("Content-Length", strconv.Itoa(len(data)))
		_, _ = w.Write(data)
	}
}
