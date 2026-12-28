//go:build linux

package files

import (
	"archive/zip"
	"bytes"
	"context"
	"hash/crc32"
	"io"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

func TestSharedArchive(t *testing.T) {
	s, root := service(t)
	s.Writable = false
	for name, data := range map[string]string{"a": "abc", "夏": "\x00\xff"} {
		if err := os.WriteFile(filepath.Join(root, name), []byte(data), 0600); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Symlink("a", filepath.Join(root, "link")); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(filepath.Join(root, "dir"), 0700); err != nil {
		t.Fatal(err)
	}
	const good = `{"files":[{"path":"a","size":3},{"path":"夏","size":2}]}`
	const read = "storage.shared.read"
	run := func(body, grant string, stop bool, want int) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest("POST", "/archive", strings.NewReader(body))
		r.Header.Set("X-Usecloud-User", "test")
		r.Header.Set("X-Usecloud-Permissions", grant)
		if stop {
			ctx, cancel := context.WithCancel(r.Context())
			cancel()
			r = r.WithContext(ctx)
		}
		w := httptest.NewRecorder()
		s.Handler().ServeHTTP(w, r)
		if w.Code != want || want != 200 && (w.Header().Get("Content-Disposition") != "" || bytes.HasPrefix(w.Body.Bytes(), []byte("PK"))) {
			t.Fatalf("got %d want %d", w.Code, want)
		}
		return w
	}
	run(good, "storage.shared.write,files.family", false, 403)
	run(good, read, true, 408)
	s.archiveSlot <- struct{}{}
	run(good, read, false, 429)
	<-s.archiveSlot
	for body, status := range map[string]int{
		good + "{}": 400, good + strings.Repeat(" ", archiveRequestLimit): 400,
		`{"files":[]}`: 400, `{"files":[{"path":"a"}]}`: 400,
		`{"files":[{"path":"a","size":-1}]}`:                                        400,
		`{"files":[{"path":"a","size":3},{"path":"missing","size":0}]}`:             404,
		`{"files":[{"path":"a","size":2}]}`:                                         400,
		`{"files":[{"path":"dir","size":0}]}`:                                       400,
		`{"files":[{"path":"link","size":3}]}`:                                      403,
		`{"files":[{"path":"../a","size":3}]}`:                                      400,
		`{"files":[{"path":"a","size":3},{"path":"b","size":9223372036854775807}]}`: 413,
	} {
		run(body, read, false, status)
	}
	w := run(good, read, false, 200)
	if w.Header().Get("Content-Length") != strconv.Itoa(w.Body.Len()) || w.Header().Get("X-Archive-CRC32") != strconv.FormatUint(uint64(crc32.ChecksumIEEE(w.Body.Bytes())), 10) {
		t.Fatal("invalid envelope")
	}
	z, err := zip.NewReader(bytes.NewReader(w.Body.Bytes()), int64(w.Body.Len()))
	if err != nil || len(z.File) != 2 {
		t.Fatal("invalid ZIP")
	}
	for i, name := range []string{"a", "夏"} {
		member := z.File[i]
		if member.Name != name || member.Method != zip.Store {
			t.Fatal("wrong member")
		}
		r, err := member.Open()
		if err != nil {
			t.Fatal(err)
		}
		data, err := io.ReadAll(r)
		r.Close()
		if err != nil || string(data) != []string{"abc", "\x00\xff"}[i] {
			t.Fatal("wrong bytes")
		}
		original, err := os.ReadFile(filepath.Join(root, name))
		if err != nil || !bytes.Equal(original, data) {
			t.Fatal("source changed")
		}
	}
}

func TestArchiveLimitsAndCollisions(t *testing.T) {
	var zero int64
	for _, pair := range [][2]string{{"a", "a"}, {"a", "sub/A"}, {"K", "K"}, {"é", "e\u0301"}, {"a", "COM1.txt"}, {"a", "file."}, {"a", "C:stream"}} {
		if _, err := archiveSize([]archiveItem{{pair[0], &zero}, {pair[1], &zero}}); err == nil {
			t.Fatal(pair)
		}
	}
	size := int64(archiveLimit)
	items := []archiveItem{{"a", &size}}
	for i := range 9 {
		items = append(items, archiveItem{strconv.Itoa(i), &zero})
	}
	if n, err := archiveSize(items); err != nil || n != archiveLimit {
		t.Fatal(n, err)
	}
	if _, err := archiveSize(append(items, archiveItem{"extra", &zero})); err == nil {
		t.Fatal("11 files accepted")
	}
}
