//go:build linux

package main

import (
	"bytes"
	"context"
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

func planFixture(t *testing.T, entries ...string) (*service, url.Values) {
	t.Helper()
	s, q := searchFixture(t, diffTar(t, 1, entries...))
	q.Del("search")
	q.Del("q")
	q.Set("folderPlan", "1")
	q.Set("folder", "top")
	q.Set("target", "Recovered/copy")
	if err := os.Mkdir(filepath.Join(s.root, "Recovered"), 0700); err != nil {
		t.Fatal(err)
	}
	return s, q
}
func previewRequest(q url.Values) *http.Request {
	r := diffRequest(q)
	r.URL.Path = folderPlanInternal
	r.RequestURI = r.URL.RequestURI()
	return r
}
func checkPreview(t *testing.T, s *service, r *http.Request, status int) folderPlan {
	t.Helper()
	w := httptest.NewRecorder()
	s.handler().ServeHTTP(w, r)
	if w.Code != status || w.Header().Get("Content-Disposition") != "" || w.Body.Len() > 512 || strings.Contains(w.Body.String(), "private") {
		t.Fatalf("want %d got %d %.120s", status, w.Code, w.Body.String())
	}
	var v folderPlan
	if status != 200 {
		if strings.ContainsAny(w.Body.String(), "{}") {
			t.Fatal("partial response")
		}
		return v
	}
	if err := json.Unmarshal(w.Body.Bytes(), &v); err != nil {
		t.Fatal(err)
	}
	b, _ := json.Marshal(v)
	q := r.URL.Query()
	if !bytes.Equal(b, w.Body.Bytes()) || !v.Complete || v.Plan != q.Get("plan") || v.Source != q.Get("source") || v.Snapshot != q.Get("snapshot") || v.Revision != q.Get("revision") || v.Target != q.Get("target") || v.Folder != q.Get("folder") || w.Header().Get("Cache-Control") != "no-store" || w.Header().Get("Content-Type") != "application/json" {
		t.Fatal("invalid report")
	}
	return v
}
func TestFolderPlanSummary(t *testing.T) {
	s, q := planFixture(t, "top", "top/Фото", "top/Фото/private=private", "top/zero=", "top/empty", "top2", "top2/a=private")
	before, _ := json.Marshal(s.state)
	v := checkPreview(t, s, previewRequest(q), 200)
	if v.Files != 2 || v.Directories != 3 || v.Bytes != 7 {
		t.Fatal(v)
	}
	q.Set("folder", "top/empty")
	q.Set("target", "Новая")
	v = checkPreview(t, s, previewRequest(q), 200)
	if v.Files != 0 || v.Directories != 1 || v.Bytes != 0 {
		t.Fatal(v)
	}
	after, _ := json.Marshal(s.state)
	if !bytes.Equal(before, after) {
		t.Fatal("state changed")
	}
	for _, name := range []string{"Recovered/copy", "Новая"} {
		if _, err := os.Lstat(filepath.Join(s.root, name)); !os.IsNotExist(err) {
			t.Fatal("target created")
		}
	}
}
func TestFolderPlanDenied(t *testing.T) {
	s, q := planFixture(t, "top", "top/private=secret")
	r := previewRequest(q)
	r.URL.Path = "/restore"
	checkPreview(t, s, r, 400)
	if validSelection(url.Values{"plan": {"default"}, "snapshot": {"a"}, "file": {"."}, "pick": {"."}}) {
		t.Fatal("legacy fallback")
	}
	for _, h := range []string{"X-Usecloud-User", "X-Usecloud-Permissions"} {
		r := previewRequest(q)
		r.Header.Del(h)
		checkPreview(t, s, r, 403)
	}
	for _, suffix := range []string{"&target=a", "&search=1", "&pick=.", "&compare=1"} {
		r := previewRequest(q)
		r.URL.RawQuery += suffix
		checkPreview(t, s, r, 400)
	}
	for _, name := range []string{".", "../copy", ".hidden/x", "a/.upload-t", "/file", "a//b", "bad\n"} {
		q.Set("target", name)
		checkPreview(t, s, previewRequest(q), 400)
	}
	for i := range 150 {
		if err := os.WriteFile(filepath.Join(s.root, "Recovered", fmt.Sprint(i)), nil, 0600); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Symlink("missing", filepath.Join(s.root, "link")); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"Recovered", "Recovered/149", "link", "link/new", "missing/name"} {
		q.Set("target", name)
		checkPreview(t, s, previewRequest(q), 409)
	}
	q.Set("target", "Recovered/copy")
	q.Set("revision", strings.Repeat("0", 64))
	checkPreview(t, s, previewRequest(q), 409)
	if _, err := os.Stat(filepath.Join(s.data, "dump-a")); !os.IsNotExist(err) {
		t.Fatal("unexpected read")
	}
}
func TestFolderPlanBounds(t *testing.T) {
	entries := []string{"top"}
	for i := range 255 {
		entries = append(entries, fmt.Sprintf("top/%d=x", i))
	}
	s, q := planFixture(t, entries...)
	if v := checkPreview(t, s, previewRequest(q), 200); v.Files != 255 || v.Bytes != 255 {
		t.Fatal(v)
	}
	s, q = planFixture(t, append(entries, "top/more=")...)
	checkPreview(t, s, previewRequest(q), 413)
	s, q = planFixture(t, "top", "K=x", "K=y")
	checkPreview(t, s, previewRequest(q), 422)
	s, q = planFixture(t, "top=private")
	checkPreview(t, s, previewRequest(q), 422)
}
func TestFolderPlanDuringRead(t *testing.T) {
	for _, id := range []string{"stale", "collision", "replace", "cancel"} {
		t.Run(id, func(t *testing.T) {

			s, q := planFixture(t, "top", "top/private=x")
			wait := filepath.Join(s.data, "wait-a")
			if err := os.WriteFile(wait, nil, 0600); err != nil {
				t.Fatal(err)
			}
			ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
			defer cancel()
			done := make(chan *httptest.ResponseRecorder, 1)
			go func() {
				w := httptest.NewRecorder()
				s.handler().ServeHTTP(w, previewRequest(q).WithContext(ctx))
				done <- w
			}()
			for {
				if _, err := os.Stat(filepath.Join(s.data, "dump-a")); err == nil {
					break
				}
				select {
				case <-ctx.Done():
					t.Fatal("fixture not reached")
				case <-time.After(time.Millisecond):
				}
			}
			checkPreview(t, s, previewRequest(q), 409)
			want := 409
			if id == "cancel" {
				cancel()
				want = 408
			} else if id == "collision" {
				if err := os.Mkdir(filepath.Join(s.root, q.Get("target")), 0700); err != nil {
					t.Fatal(err)
				}
			} else if id == "replace" {
				parent := filepath.Join(s.root, "Recovered")
				if err := os.Rename(parent, parent+"-old"); err != nil {
					t.Fatal(err)
				}
				if err := os.Mkdir(parent, 0700); err != nil {
					t.Fatal(err)
				}
			} else {
				s.mu.Lock()
				s.retentionEpoch = "rotated"
				s.mu.Unlock()
			}
			if err := os.Remove(wait); err != nil {
				t.Fatal(err)
			}
			w := <-done
			if w.Code != want || strings.Contains(w.Body.String(), "private") || strings.Contains(w.Body.String(), "complete") {
				t.Fatal(w.Code, w.Body.String())
			}

			if _, err := os.Stat(filepath.Join(s.data, "dump-b")); !os.IsNotExist(err) {
				t.Fatal("unexpected second read")
			}
			if !s.limits.download.acquire() {
				t.Fatal("slot leaked")
			}
			s.limits.download.release()
		})
	}
}
func TestFolderPlanSize(t *testing.T) {
	for _, n := range []int{8 << 20, 8<<20 + 1} {
		s, q := planFixture(t, "top", "top/x="+strings.Repeat("x", n))
		if n > 8<<20 {
			checkPreview(t, s, previewRequest(q), 413)
		} else if v := checkPreview(t, s, previewRequest(q), 200); v.Bytes != 8<<20 {
			t.Fatal(v)
		}
	}
}

func TestFolderPlanMappedLimits(t *testing.T) {
	entries := []string{"top"}
	for i := range 255 {
		entries = append(entries, fmt.Sprintf("top/%d=private", i))
	}
	s, q := planFixture(t, entries...)
	q.Set("target", "Recovered/"+strings.Repeat("a", 255))
	checkPreview(t, s, previewRequest(q), 413)
	q.Set("target", strings.Repeat("p/", 63)+"x")
	checkPreview(t, s, previewRequest(q), 400)
}
