package gateway

import (
	"archive/tar"
	"bytes"
	"context"
	"fmt"
	"io"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"

	"usecloudos/backend/internal/registry"
)

const subtreeURL = "/api/apps/backup/restore?plan=default&snapshot=snap&source=docs&file=.&pick=.&subtree=Photos&revision=" + compareRevision

func testSubtree(t *testing.T, names ...string) []byte {
	t.Helper()
	var b bytes.Buffer
	w := tar.NewWriter(&b)
	for _, name := range names {
		h := &tar.Header{Name: name, Mode: 0600, Typeflag: tar.TypeReg, Size: 1, Format: tar.FormatPAX}
		if strings.HasSuffix(name, "/") {
			h.Typeflag = tar.TypeDir
			h.Mode = 0700
			h.Size = 0
		}
		if err := w.WriteHeader(h); err != nil {
			t.Fatal(err)
		}
		if h.Size > 0 {
			if _, err := w.Write([]byte("x")); err != nil {
				t.Fatal(err)
			}
		}
	}
	if err := w.Close(); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

func TestSubtreeSeparators(t *testing.T) {
	for _, target := range []string{subtreeURL + "&", strings.Replace(subtreeURL, "&", "&&", 1)} {
		r := httptest.NewRequest("GET", target, nil)
		w := httptest.NewRecorder()
		// Nil transport: invalid raw queries must stop before authority or upstream.
		Gateway{}.backupSubtree(w, r, r.URL.Query(), registry.Application{}, nil)
		if w.Code != 400 || w.Header().Get("Content-Disposition") != "" || strings.Contains(w.Body.String(), "ustar") {
			t.Fatal("empty query segment", w.Code)
		}
	}
}

func TestSubtreeRequest(t *testing.T) {
	for _, pair := range [][2]string{{"file=.", "file=x"}, {"pick=.", "pick=a"}, {"plan=default", "plan="}, {"snapshot=snap", "snapshot=.."}, {"source=docs", "source=../secret"}, {compareRevision, strings.ToUpper(compareRevision)}, {"subtree=Photos", "subtree=" + strings.Repeat("a", 8192)}, {"/restore", "/%72estore"}} {
		r := httptest.NewRequest("GET", strings.Replace(subtreeURL, pair[0], pair[1], 1), nil)
		if validSubtreeRequest(r, r.URL.Query()) {
			t.Fatal(pair[0])
		}
	}
	for _, suffix := range []string{"&plan=a", "&%70ick=.", "&unknown=x", "&browse=1", "&trial=1", "&file=.", "&revision=x", "&subtree=y"} {
		r := httptest.NewRequest("GET", subtreeURL+suffix, nil)
		if validSubtreeRequest(r, r.URL.Query()) {
			t.Fatal(suffix)
		}
	}
	for _, name := range []string{"", ".", "..", "/Photos", "Photos//sub", "Photos/../etc", "a%00", "%ff", "a%5cb", "a%252fb", "a%3Ab", ".upload-tmp", strings.Repeat("a", 256)} {
		r := httptest.NewRequest("GET", strings.Replace(subtreeURL, "Photos", name, 1), nil)
		if validSubtreeRequest(r, r.URL.Query()) {
			t.Fatal(name)
		}
	}
	for _, key := range []string{"Range", "If-Range", "If-Match", "If-None-Match", "If-Modified-Since", "If-Unmodified-Since", "Expect", "Upgrade", "Trailer"} {
		r := httptest.NewRequest("GET", subtreeURL, nil)
		r.Header.Set(key, "")
		if validSubtreeRequest(r, r.URL.Query()) {
			t.Fatal(key)
		}
	}
	r := httptest.NewRequest("GET", subtreeURL, strings.NewReader("body"))
	if validSubtreeRequest(r, r.URL.Query()) {
		t.Fatal("body")
	}
}
func TestSubtreeArchive(t *testing.T) {
	valid := func(b []byte) bool { return validSubtreeArchive(t.Context(), b, "Photos") }
	a := testSubtree(t, "Photos/", "Photos/sub/", "Photos/sub/фото", "Photos/фото", "Photos/empty/")
	nested := testSubtree(t, "archive/Photos/", "archive/Photos/test")
	if !validSubtreeArchive(t.Context(), nested, "archive/Photos") || validSubtreeArchive(t.Context(), nested, "archive") {
		t.Fatal("incorrect subtree root")
	}
	if !valid(a) || !valid(testSubtree(t, "Photos/")) {
		t.Fatal("valid archive denied")
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if validSubtreeArchive(ctx, a, "Photos") {
		t.Fatal("cancelled")
	}
	for _, names := range [][]string{{}, {"Photos"}, {"Photos/sub"}, {"Photos/", "Photos2/x"}, {"Photos/", "Photos/../bad"}, {"Photos/", "Photos/a", "Photos/A"}, {"Photos/", "Photos/a", "Photos/a"}, {"Photos/", "Photos/x", "Photos/x/y"}, {"Photos/", "Photos/x/y"}, {"Photos/", "Photos/e\u0301"}} {
		if valid(testSubtree(t, names...)) {
			t.Fatal(names)
		}
	}
	for _, bad := range [][]byte{a[:len(a)-1], a[:len(a)-512], a[:len(a)-1024], append(bytes.Clone(a), 0), append(bytes.Clone(a), a...), make([]byte, maxSubtreeBody+1)} {
		if valid(bad) {
			t.Fatal("invalid framing", len(bad))
		}
	}
	for _, h := range []tar.Header{
		{Typeflag: tar.TypeSymlink, Linkname: "bad"}, {Typeflag: tar.TypeLink, Linkname: "Photos/x"}, {Typeflag: tar.TypeFifo}, {Mode: 0644}, {Mode: 0600, Uid: 1}, {Mode: 0600, PAXRecords: map[string]string{"hidden": "x"}}, {Mode: 0600, Size: 8<<20 + 1},
	} {
		var b bytes.Buffer
		b.Write(a[:512])
		w := tar.NewWriter(&b)
		h.Name = "Photos/x"
		if err := w.WriteHeader(&h); err != nil {
			t.Fatal(err)
		}
		if _, err := w.Write(make([]byte, h.Size)); err != nil {
			t.Fatal(err)
		}
		if err := w.Close(); err != nil {
			t.Fatal(err)
		}
		if valid(b.Bytes()) {
			t.Fatal(h)
		}
	}
	names := []string{"Photos/"}
	for i := 0; i < 255; i++ {
		names = append(names, fmt.Sprintf("Photos/%03d", i))
	}
	if !valid(testSubtree(t, names...)) || valid(testSubtree(t, append(names, "Photos/extra")...)) {
		t.Fatal("entry bound")
	}
	for i := 1; i < len(names); i++ {
		names[i] += strings.Repeat("x", 252)
	}
	if valid(testSubtree(t, names...)) {
		t.Fatal("path budget")
	}
}

// The first block is the root directory. The next one is the local PAX
// header for the Unicode file. Alter just the first byte after its payload.
func corruptSubtreePAXPadding(t *testing.T, archive []byte) []byte {
	t.Helper()
	const block = 512
	if len(archive) < 3*block || archive[block+156] != tar.TypeXHeader {
		t.Fatal("missing PAX header")
	}
	size, err := strconv.ParseUint(strings.TrimRight(string(archive[block+124:block+136]), "\x00 "), 8, 64)
	if err != nil || size == 0 || size >= block || archive[2*block+size] != 0 {
		t.Fatal("expected one padded PAX record")
	}
	bad := bytes.Clone(archive)
	bad[2*block+size] = 0x41
	return bad
}

func TestSubtreeHiddenPAXPadding(t *testing.T) {
	original := testSubtree(t, "Photos/", "Photos/текст")
	bad := corruptSubtreePAXPadding(t, original)
	// The ordinary logical reader still sees exactly the expected entries.
	r := tar.NewReader(bytes.NewReader(bad))
	for _, name := range []string{"Photos/", "Photos/текст"} {
		h, err := r.Next()
		if err != nil || h.Name != name {
			t.Fatal("unexpected logical entry", err)
		}
	}
	if data, err := io.ReadAll(r); err != nil || string(data) != "x" {
		t.Fatal("file changed")
	}
	if _, err := r.Next(); err != io.EOF {
		t.Fatal("unexpected logical tail", err)
	}
	if !validSubtreeArchive(t.Context(), original, "Photos") || validSubtreeArchive(t.Context(), bad, "Photos") {
		t.Fatal("PAX padding not enforced")
	}
}
