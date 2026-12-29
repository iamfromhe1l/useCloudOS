//go:build linux

package main

import (
	"archive/tar"
	"bytes"
	"context"
	"crypto/sha256"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

func TestSubtreeDownload(t *testing.T) {
	s := newFixture(t)
	s.engine = filepath.Join(s.data, "fixture")
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	must(os.WriteFile(s.engine, []byte(contentFixture), 0700))
	source := filepath.Join(s.root, "source")
	for _, dir := range []string{"top/dir/empty", "top/dir/sub", "top/dir-more"} {
		must(os.MkdirAll(filepath.Join(source, dir), 0700))
	}
	file := filepath.Join(source, "top/dir/sub/текст")
	must(os.WriteFile(file, []byte("saved"), 0755))
	must(os.WriteFile(filepath.Join(source, "top/dir-more/private"), []byte("sibling"), 0600))
	plans, err := loadPlans(s)
	must(err)
	h := plans.handler()
	id := createTestPlan(t, h, `{"source":"source","sourceKind":"directory"}`)
	snapshot := waitForSnapshot(t, h, id)
	p := plans.plans[id]
	p.mu.Lock()
	revision := p.entryCopyPoints()[0].Revision
	p.mu.Unlock()
	must(os.WriteFile(file, []byte("now"), 0600))
	q := url.Values{"plan": {id}, "snapshot": {snapshot}, "source": {"source"}, "revision": {revision}, "file": {"."}, "pick": {"."}, "subtree": {"top/dir"}}
	request := func(raw string) *http.Request {
		r := httptest.NewRequest("GET", subtreeInternal+"?"+raw, nil)
		r.Header.Set("X-Usecloud-User", "owner")
		r.Header.Set("X-Usecloud-Permissions", "storage.shared.read,background.run")
		return r
	}
	send := func(r *http.Request, code int) *httptest.ResponseRecorder {
		t.Helper()
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != code || bytes.Contains(w.Body.Bytes(), []byte("sibling")) || code != 200 && (w.Header().Get("Content-Disposition") != "" || w.Header().Get("Content-Type") == "application/x-tar" || bytes.HasPrefix(w.Body.Bytes(), []byte("dir/")) || bytes.Contains(w.Body.Bytes(), []byte("saved"))) {
			t.Fatalf("got %d want %d: %.80s", w.Code, code, w.Body.String())
		}
		return w
	}
	check := func(name string, expected map[string]string) {
		t.Helper()
		q.Set("subtree", name)
		w := send(request(q.Encode()), 200)
		if w.Header().Get("Content-Type") != "application/x-tar" || w.Header().Get("Content-Disposition") != "attachment; filename=snapshot-folder.tar" || w.Header().Get("Cache-Control") != "no-store" || w.Header().Get("Content-Length") != strconv.Itoa(w.Body.Len()) || w.Header().Get("X-Content-Type-Options") != "nosniff" || w.Header().Get("Accept-Ranges") != "" {
			t.Fatal(w.Header())
		}
		tr := tar.NewReader(w.Body)
		for {
			hdr, err := tr.Next()
			if err == io.EOF {
				break
			}
			must(err)
			data, err := io.ReadAll(tr)
			must(err)
			want, ok := expected[hdr.Name]
			dir := strings.HasSuffix(hdr.Name, "/")
			if !ok || string(data) != want || dir && (hdr.Typeflag != tar.TypeDir || hdr.Mode != 0700) || !dir && (hdr.Typeflag != tar.TypeReg || hdr.Mode != 0600) || hdr.Linkname != "" || hdr.Uid != 0 || hdr.Gid != 0 {
				t.Fatal(hdr)
			}
			delete(expected, hdr.Name)
		}
		if len(expected) > 0 {
			t.Fatal(expected)
		}
	}
	check("top/dir", map[string]string{"top/dir/": "", "top/dir/empty/": "", "top/dir/sub/": "", "top/dir/sub/текст": "saved"})
	check("top/dir/empty", map[string]string{"top/dir/empty/": ""})
	q.Set("subtree", "top/dir")
	r := request(q.Encode())
	r.Method = "HEAD"
	send(r, 400)
	r = request(q.Encode())
	r.ContentLength = 1
	send(r, 400)
	if !p.limits.download.acquire() {
		t.Fatal("slot unavailable")
	}
	send(request(q.Encode()), 409)
	p.limits.download.release()
	for _, raw := range []string{q.Encode(), "plan=" + id + "&snapshot=" + snapshot + "&subtree=top", "plan=" + id + "&snapshot=" + snapshot + "&SubTree=top", "plan=" + id + "&snapshot=" + snapshot + "&%73ubtree=%zz"} {
		send(httptest.NewRequest("GET", "/restore?"+raw, nil), 400)
	}
	for _, name := range []string{"", ".", "..", "/top", "top/", "top//dir", "top/../dir", "top\\dir", "top/dir.", "top/dir ", "top/dir\n", "top/dir\x00", "top:" + strings.Repeat("x", 8192)} {
		q.Set("subtree", name)
		send(request(q.Encode()), 400)
	}
	q.Set("subtree", "top/dir")
	for key := range q {
		send(request(q.Encode()+"&"+key+"="+url.QueryEscape(q.Get(key))), 400)
		value := q.Get(key)
		q.Del(key)
		send(request(q.Encode()), 400)
		q.Set(key, value)
	}
	for _, extra := range []string{"&pick=top", "&trial=1", "&browse=1", "&copy=entry", "&after=x", "&unknown=x", "&"} {
		send(request(q.Encode()+extra), 400)
	}
	for _, h := range []string{"Range", "If-Range", "If-None-Match", "If-Match", "If-Modified-Since", "If-Unmodified-Since", "Expect", "Upgrade"} {
		r := request(q.Encode())
		r.Header.Add(h, "")
		r.Header.Add(h, "*")
		send(r, 400)
	}
	for _, h := range []string{"X-Usecloud-User", "X-Usecloud-Permissions"} {
		r := request(q.Encode())
		r.Header.Del(h)
		send(r, 403)
		r = request(q.Encode())
		r.Header.Add(h, r.Header.Get(h))
		send(r, 403)
	}
	for _, grant := range []string{"background.run", "storage.shared.read", "storage.shared.read.other,background.run"} {
		r := request(q.Encode())
		r.Header.Set("X-Usecloud-Permissions", grant)
		send(r, 403)
	}
	for _, tc := range []struct {
		key, value string
		code       int
	}{
		{"subtree", "top/Dir", 404}, {"subtree", "top/dir/sub/текст", 422}, {"source", "elsewhere", 409}, {"snapshot", "missing", 409}, {"revision", strings.Repeat("A", 64), 400}, {"revision", strings.Repeat("0", 64), 409}, {"file", "top/dir", 400}, {"pick", "top/dir", 400},
	} {
		old := q.Get(tc.key)
		q.Set(tc.key, tc.value)
		send(request(q.Encode()), tc.code)
		q.Set(tc.key, old)
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	send(request(q.Encode()).WithContext(ctx), 408)
	stale := &entryCopyRecorder{httptest.NewRecorder(), func() { p.mu.Lock(); p.retentionEpoch = "changed"; p.mu.Unlock() }}
	h.ServeHTTP(stale, request(q.Encode()))
	if stale.Code != 409 || stale.Header().Get("Content-Disposition") != "" || bytes.Contains(stale.Body.Bytes(), []byte("saved")) {
		t.Fatal("late revision")
	}
	p.mu.Lock()
	q.Set("revision", p.entryCopyPoints()[0].Revision)
	p.mu.Unlock()
	payload := filepath.Join(p.data, "payload")
	original, err := os.ReadFile(payload)
	must(err)
	must(os.WriteFile(payload, bytes.Replace(original, []byte("sibling"), []byte("mutated"), 1), 0600))
	send(request(q.Encode()), 422)
	p.mu.Lock()
	p.state.Jobs[0].ContentSHA256 = nil
	p.mu.Unlock()
	send(request(q.Encode()), 409)
	if data, err := os.ReadFile(file); err != nil || string(data) != "now" {
		t.Fatal("source changed")
	}
	// Independently pin malformed fixtures so the digest check cannot mask
	// structural errors in entries outside the requested folder.
	q.Set("subtree", "dir")
	submit := func(raw []byte, code int) {
		t.Helper()
		must(os.WriteFile(payload, raw, 0600))
		digest := fmt.Sprintf("%x", sha256.Sum256(raw))
		p.mu.Lock()
		p.state.Jobs[0].ContentSHA256 = &digest
		q.Set("revision", p.entryCopyPoints()[0].Revision)
		p.mu.Unlock()
		send(request(q.Encode()), code)
	}
	// Pin each mutation as a new trusted fixture, including the padding
	// hidden by tar.Reader.Next between a local PAX record and its file.
	pax := trialArchive(t, "dir/", "dir/текст")
	if pax[512+156] != tar.TypeXHeader {
		t.Fatal("missing physical PAX header")
	}
	n, err := strconv.ParseInt(strings.TrimRight(string(pax[512+124:512+136]), "\x00 "), 8, 64)
	must(err)
	if n <= 0 || n >= 512 || pax[1024+n] != 0 {
		t.Fatal("expected PAX padding")
	}
	submit(pax, 200)
	damaged := bytes.Clone(pax)
	damaged[1024+n] = 1
	submit(damaged, 422)
	submit(pax[:1024+n], 422)
	submit(append(bytes.Clone(pax), make([]byte, 512)...), 422)
	badRecord := bytes.Clone(pax)
	badRecord[1024] = '9'
	submit(badRecord, 422)
	badTail := bytes.Clone(pax)
	badTail[1024+n-1] = '!'
	submit(badTail, 422)
	// Keep the header checksum valid so it cannot mask a bad size.
	for _, field := range []string{"77777777777\x00", "00000000008\x00", "00000000001\x00"} {
		raw := bytes.Clone(pax)
		header := raw[512:1024]
		copy(header[124:136], field)
		copy(header[148:156], "        ")
		sum := 0
		for _, b := range header {
			sum += int(b)
		}
		copy(header[148:156], fmt.Sprintf("%06o\x00 ", sum))
		submit(raw, 422)
	}
	valid := trialArchive(t, "dir/", "dir/a", "other")
	badPadding := bytes.Clone(valid)
	badPadding[1025] = 1
	for _, raw := range [][]byte{
		valid[:len(valid)-512], append(bytes.Clone(valid), make([]byte, 512)...), badPadding,
		trialArchive(t, "dir/", "dir/a", "dir/a"), trialArchive(t, "dir/", "dir/a", "other", "Other"),
		trialArchive(t, "dir/", "dir/K", "dir/K"), trialArchive(t, "dir/", "dir/a", "../bad"),
		trialArchive(t, "dir/", "dir/a", "control\n"), trialArchive(t, "dir/", "dir/a", "missing/child"),
		trialArchive(t, "dir/child", "dir/"),
	} {
		submit(raw, 422)
	}
	sparse := testArchive(t, []tar.Header{{Name: "dir/", Typeflag: tar.TypeDir}, {Name: "outside", Typeflag: tar.TypeReg, Format: tar.FormatPAX, PAXRecords: map[string]string{"XXX.sparse.map": "0,1"}}})
	sparseData, err := io.ReadAll(sparse)
	must(err)
	if !bytes.Contains(sparseData, []byte("XXX.sparse.map")) {
		t.Fatal("missing PAX test record")
	}
	submit(bytes.Replace(sparseData, []byte("XXX.sparse.map"), []byte("GNU.sparse.map"), 1), 422)
	for _, kind := range []byte{tar.TypeSymlink, tar.TypeLink, tar.TypeFifo, tar.TypeChar} {
		f := testArchive(t, []tar.Header{{Name: "dir/", Typeflag: tar.TypeDir}, {Name: "outside", Typeflag: kind, Linkname: "dir"}})
		data, err := io.ReadAll(f)
		must(err)
		submit(data, 422)
	}
	names := []string{"dir/"}
	for i := 1; i < 256; i++ {
		names = append(names, fmt.Sprintf("dir/%03d", i))
	}
	submit(trialArchive(t, names...), 200)
	submit(trialArchive(t, append(names, "dir/extra")...), 413)
	prefix := "dir/" + strings.Repeat("p", 200) + "/"
	names = []string{"dir/", prefix}
	for i := 0; i < 200; i++ {
		names = append(names, prefix+strings.Repeat("x", 200)+strconv.Itoa(i))
	}
	submit(trialArchive(t, names...), 413)
	for _, size := range []int{8 << 20, 8<<20 + 1} {
		var buf bytes.Buffer
		tw := tar.NewWriter(&buf)
		must(tw.WriteHeader(&tar.Header{Name: "dir/", Typeflag: tar.TypeDir}))
		must(tw.WriteHeader(&tar.Header{Name: "dir/file", Typeflag: tar.TypeReg, Size: int64(size)}))
		_, err := tw.Write(make([]byte, size))
		must(err)
		must(tw.Close())
		if size == 8<<20 {
			submit(buf.Bytes(), 200)
		} else {
			submit(buf.Bytes(), 413)
		}
	}
}
