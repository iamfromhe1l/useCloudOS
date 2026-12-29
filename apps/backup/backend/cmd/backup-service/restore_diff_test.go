//go:build linux

package main

import (
	"archive/tar"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func diffTar(t *testing.T, stamp int64, entries ...string) []byte {
	t.Helper()
	var b bytes.Buffer
	tw := tar.NewWriter(&b)
	for _, item := range entries {
		name, data, file := strings.Cut(item, "=")
		h := &tar.Header{Name: name, Size: int64(len(data)), Typeflag: tar.TypeReg, ModTime: time.Unix(stamp, 0), Format: tar.FormatPAX}
		if !file {
			h.Typeflag = tar.TypeDir
			h.Name += "/"
		}
		if err := tw.WriteHeader(h); err != nil {
			t.Fatal(err)
		}
		if _, err := tw.Write([]byte(data)); err != nil {
			t.Fatal(err)
		}
	}
	if err := tw.Close(); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

const diffFixtureScript = `#!/bin/sh
set -eu
case "$6" in
 ls)
 size=$(wc -c < "$HOME/$8")
 if [ "$8" = b ] && [ -f "$HOME/large" ]; then size=1073741824; fi
 printf '{"message_type":"node","type":"file","path":"%s","size":%s}\n' "$9" "$size";;
 dump)
 touch "$HOME/dump-$7"
 while [ -f "$HOME/wait-$7" ]; do sleep 0.01; done
 cat "$HOME/$7";;
 *) exit 1;;
esac
`

func diffFixture(t *testing.T, a, b []byte) (*service, url.Values) {
	t.Helper()
	s := newFixture(t)
	s.engine = filepath.Join(s.data, "fixture")
	if err := os.WriteFile(s.engine, []byte(diffFixtureScript), 0700); err != nil {
		t.Fatal(err)
	}
	s.state.Source = "albums"
	s.state.SourceKind = directorySource
	for i, data := range [][]byte{a, b} {
		id := []string{"a", "b"}[i]
		if err := os.WriteFile(filepath.Join(s.data, id), data, 0600); err != nil {
			t.Fatal(err)
		}
		digest := fmt.Sprintf("%x", sha256.Sum256(data))
		s.state.Jobs = append(s.state.Jobs, job{Snapshot: id, Status: "succeeded", Kind: "backup", ContentSHA256: &digest})
	}
	points := s.entryCopyPoints()
	return s, url.Values{"plan": {legacyPlanID}, "source": {"albums"}, "from": {"a"}, "to": {"b"}, "fromRevision": {points[0].Revision}, "toRevision": {points[1].Revision}, "diff": {"1"}, "file": {"."}, "pick": {"."}}
}
func diffRequest(q url.Values) *http.Request {
	r := httptest.NewRequest("GET", diffInternal+"?"+q.Encode(), nil)
	r.Header.Set("X-Usecloud-User", "owner")
	r.Header.Set("X-Usecloud-Permissions", "background.run,storage.shared.read")
	return r
}
func checkDiff(t *testing.T, s *service, r *http.Request, status int) diffResult {
	t.Helper()
	w := httptest.NewRecorder()
	s.handler().ServeHTTP(w, r)
	if w.Code != status || w.Header().Get("Content-Disposition") != "" {
		t.Fatalf("want %d got %d %.120s", status, w.Code, w.Body.String())
	}
	var d diffResult
	if status != 200 {
		if strings.ContainsAny(w.Body.String(), "{}") || strings.Contains(w.Body.String(), "private") || w.Body.Len() > 100 {
			t.Fatal("leaked response")
		}
		return d
	}
	if err := json.Unmarshal(w.Body.Bytes(), &d); err != nil {
		t.Fatal(err)
	}
	canonical, _ := json.Marshal(d)
	if !bytes.Equal(canonical, w.Body.Bytes()) || !d.Complete || d.Changes == nil || w.Header().Get("Cache-Control") != "no-store" || w.Header().Get("Content-Type") != "application/json" {
		t.Fatal(w.Body.String())
	}
	return d
}

func TestSnapshotDiff(t *testing.T) {
	a := diffTar(t, 1, "folder", "folder/雪=private", "zero=", "mixed", "old=", "big="+strings.Repeat("x", 66001), "tail=1")
	b := diffTar(t, 2, "new", "mixed=", "zero=", "folder", "folder/雪=PRIVATE", "big="+strings.Repeat("x", 66001), "tail=12")
	s, q := diffFixture(t, a, b)
	d := checkDiff(t, s, diffRequest(q), 200)
	if d.Summary != (diffSummary{1, 1, 2, 1, 3}) || d.FromRevision != q.Get("fromRevision") || d.ToRevision != q.Get("toRevision") || d.From != "a" || d.To != "b" || d.Source != "albums" || d.Plan != legacyPlanID {
		t.Fatal(d)
	}
	raw, _ := json.Marshal(d.Changes)
	if string(raw) != `[{"path":"folder/雪","status":"changed","fromSize":7,"toSize":7},{"path":"mixed","status":"typeChanged","fromKind":"directory","fromSize":0,"toKind":"file","toSize":0},{"path":"new","status":"added","toKind":"directory","toSize":0},{"path":"old","status":"removed","fromKind":"file","fromSize":0},{"path":"tail","status":"changed","fromSize":1,"toSize":2}]` {
		t.Fatal(string(raw))
	}
	q["from"], q["to"] = q["to"], q["from"]
	q["fromRevision"], q["toRevision"] = q["toRevision"], q["fromRevision"]
	reverse := checkDiff(t, s, diffRequest(q), 200)
	if reverse.Changes[2].Status != "removed" || reverse.Changes[3].Status != "added" || reverse.Changes[1].FromKind != "file" {
		t.Fatal(reverse)
	}
	empty := diffTar(t, 1)
	s, q = diffFixture(t, empty, empty)
	if d := checkDiff(t, s, diffRequest(q), 200); len(d.Changes) != 0 || d.Summary != (diffSummary{}) {
		t.Fatal(d)
	}
}

func TestSnapshotDiffDenied(t *testing.T) {
	data := diffTar(t, 1, "private=x")
	s, q := diffFixture(t, data, data)
	for _, extra := range []string{"&pick=.", "&entry=x", "&snapshot=a", "&diff=1", "&trial=1", "&" + strings.Repeat("z", 8192)} {
		r := diffRequest(q)
		r.URL.RawQuery += extra
		checkDiff(t, s, r, 400)
	}
	for _, key := range []string{"Range", "If-Match", "If-Range", "If-None-Match", "If-Modified-Since", "If-Unmodified-Since", "Expect", "Upgrade"} {
		r := diffRequest(q)
		r.Header.Add(key, "")
		checkDiff(t, s, r, 400)
	}
	for _, grant := range []string{"background.run", "storage.shared.read"} {
		r := diffRequest(q)
		r.Header.Set("X-Usecloud-Permissions", grant)
		checkDiff(t, s, r, 403)
	}
	r := diffRequest(q)
	r.Header.Del("X-Usecloud-User")
	checkDiff(t, s, r, 403)
	r = diffRequest(q)
	r.ContentLength = 1
	checkDiff(t, s, r, 400)
	checkDiff(t, s, httptest.NewRequest("GET", "/restore?snapshot=a&DiFF=1", nil), 400)
	for key, value := range map[string]string{"from": "b", "plan": "other", "diff": "0", "fromRevision": strings.Repeat("A", 64), "source": "../secret", "file": "foo", "pick": "bar"} {
		old := q.Get(key)
		q.Set(key, value)
		checkDiff(t, s, diffRequest(q), 400)
		q.Set(key, old)
	}
	for _, key := range []string{"fromRevision", "toRevision", "source"} {
		old := q.Get(key)
		q.Set(key, strings.Repeat("0", 64))
		checkDiff(t, s, diffRequest(q), 409)
		q.Set(key, old)
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	checkDiff(t, s, diffRequest(q).WithContext(ctx), 408)
	if !s.limits.download.acquire() {
		t.Fatal("leaked slot")
	}
	checkDiff(t, s, diffRequest(q), 409)
	s.limits.download.release()
	s.state.Jobs[1].ContentSHA256 = nil
	checkDiff(t, s, diffRequest(q), 409)
	if _, err := os.Stat(filepath.Join(s.data, "dump-a")); !os.IsNotExist(err) {
		t.Fatal("unexpected dump")
	}
}

func TestSnapshotDiffIntegrity(t *testing.T) {
	data := diffTar(t, 1, "private=x")
	for _, id := range []string{"a", "b"} {
		s, q := diffFixture(t, data, data)
		if err := os.WriteFile(filepath.Join(s.data, id), diffTar(t, 1, "private=y"), 0600); err != nil {
			t.Fatal(err)
		}
		checkDiff(t, s, diffRequest(q), 422)
	}
	padding := diffTar(t, 1, "雪=x")
	padding[1023] = 1
	for _, bad := range [][]byte{padding, diffTar(t, 1, "K=x", "K=y"), diffTar(t, 1, "same=", "same="), diffTar(t, 1, "missing/parent="), data[:len(data)-512]} {
		s, q := diffFixture(t, data, bad)
		checkDiff(t, s, diffRequest(q), 422)
	}
}

func TestSnapshotDiffLimits(t *testing.T) {
	data := diffTar(t, 1, "private=x")
	s, q := diffFixture(t, data, data)
	if err := os.WriteFile(filepath.Join(s.data, "large"), nil, 0600); err != nil {
		t.Fatal(err)
	}
	checkDiff(t, s, diffRequest(q), 413)
	if _, err := os.Stat(filepath.Join(s.data, "dump-b")); !os.IsNotExist(err) {
		t.Fatal("second dump started")
	}
	entries := []string{}
	for i := 0; i < 256; i++ {
		entries = append(entries, fmt.Sprintf("%03d=", i))
	}
	s, q = diffFixture(t, diffTar(t, 1), diffTar(t, 1, entries...))
	if checkDiff(t, s, diffRequest(q), 200).Summary.Added != 256 {
		t.Fatal("at limit")
	}
	s, q = diffFixture(t, data, diffTar(t, 1, entries...))
	checkDiff(t, s, diffRequest(q), 413)
	names := diffIndex{}
	for i := 0; i < 256; i++ {
		names[fmt.Sprintf("%03d/", i)+strings.Repeat("a", 252)] = diffItem{kind: "file"}
	}
	if _, code := encodeDiff(t.Context(), q, names, nil); code != 200 {
		t.Fatal(code)
	}
	for name, item := range names {
		delete(names, name)
		names[name+"x"] = item
		break
	}
	if body, code := encodeDiff(t.Context(), q, names, nil); code != 413 || body != nil {
		t.Fatal(code)
	}
}

func TestSnapshotDiffDuringRead(t *testing.T) {
	for _, id := range []string{"a", "b", "cancel"} {
		t.Run(id, func(t *testing.T) {
			data := diffTar(t, 1, "private=x")
			s, q := diffFixture(t, data, data)
			stage := id
			if id == "cancel" {
				stage = "b"
			}
			wait := filepath.Join(s.data, "wait-"+stage)
			if err := os.WriteFile(wait, nil, 0600); err != nil {
				t.Fatal(err)
			}
			ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
			defer cancel()
			done := make(chan *httptest.ResponseRecorder, 1)
			go func() {
				w := httptest.NewRecorder()
				s.handler().ServeHTTP(w, diffRequest(q).WithContext(ctx))
				done <- w
			}()
			for {
				if _, err := os.Stat(filepath.Join(s.data, "dump-"+stage)); err == nil {
					break
				}
				select {
				case <-ctx.Done():
					t.Fatal("fixture not reached")
				case <-time.After(time.Millisecond):
				}
			}
			want := 409
			if id == "cancel" {
				cancel()
				want = 408
			} else {
				s.mu.Lock()
				s.retentionEpoch = "rotated"
				s.mu.Unlock()
			}
			if err := os.Remove(wait); err != nil {
				t.Fatal(err)
			}
			w := <-done
			if w.Code != want || strings.Contains(w.Body.String(), "private") || strings.Contains(w.Body.String(), "summary") {
				t.Fatal(w.Code, w.Body.String())
			}
			if stage == "a" {
				if _, err := os.Stat(filepath.Join(s.data, "dump-b")); !os.IsNotExist(err) {
					t.Fatal("stale second read")
				}
			}
			if !s.limits.download.acquire() {
				t.Fatal("slot leaked")
			}
			s.limits.download.release()
		})
	}
}

func TestSnapshotDiffIndexBudget(t *testing.T) {
	// Valid tree below the entry limit, but its repeated path prefixes
	// exhaust the index budget during the first logical verification pass.
	var names []string
	prefix := ""
	for range 4 {
		prefix += strings.Repeat("z", 255)
		names = append(names, prefix)
		prefix += "/"
	}
	for i := range 4096 {
		names = append(names, fmt.Sprintf("%s%d=", prefix, i))
	}
	data := diffTar(t, 1, names...)
	s, q := diffFixture(t, data, diffTar(t, 1))
	checkDiff(t, s, diffRequest(q), 413)
	if _, err := os.Stat(filepath.Join(s.data, "dump-b")); !os.IsNotExist(err) {
		t.Fatal("second dump after invalid first index")
	}
}

func TestSnapshotDiffBudgetAndDeadline(t *testing.T) {
	data := diffTar(t, 1, "empty=")
	s, q := diffFixture(t, data, data)
	ctx, cancel := context.WithDeadline(t.Context(), time.Now().Add(-time.Second))
	defer cancel()
	checkDiff(t, s, diffRequest(q).WithContext(ctx), 504)
	remaining := int64(2 * len(data))
	for _, side := range []string{"from", "to"} {
		p := url.Values{"source": {q.Get("source")}, "snapshot": {q.Get(side)}, "revision": {q.Get(side + "Revision")}}
		if _, code := s.readDiff(t.Context(), p, &remaining, nil); code != 200 {
			t.Fatal(code)
		}
	}
	if remaining != 0 {
		t.Fatal(remaining)
	}
}

func TestSnapshotDiffCanonicalRow(t *testing.T) {
	s, q := diffFixture(t, diffTar(t, 1, "notes.txt=abc"), diffTar(t, 2, "notes.txt=xyz"))
	w := httptest.NewRecorder()
	s.handler().ServeHTTP(w, diffRequest(q))
	var response struct {
		Changes []json.RawMessage `json:"changes"`
	}
	const want = `{"path":"notes.txt","status":"changed","fromSize":3,"toSize":3}`
	if w.Code != http.StatusOK || json.Unmarshal(w.Body.Bytes(), &response) != nil || len(response.Changes) != 1 || string(response.Changes[0]) != want {
		t.Fatalf("HTTP %d, expected exactly %s, got %s", w.Code, want, response.Changes)
	}
}
