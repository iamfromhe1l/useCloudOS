//go:build linux

package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"golang.org/x/sys/unix"
)

func TestCompareSnapshotPage(t *testing.T) {
	s := newFixture(t)
	s.engine = filepath.Join(s.data, "fixture")
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	must(os.WriteFile(s.engine, []byte(contentFixture), 0700))
	dir := filepath.Join(s.root, "source", "sub")
	must(os.MkdirAll(dir+"/nested", 0700))
	for _, name := range []string{".hidden", "changed", "gone", "linked", "replaced", "same", "pipe"} {
		must(os.WriteFile(dir+"/"+name, []byte("old"), 0600))
	}
	for i := 0; i < 101; i++ {
		must(os.WriteFile(fmt.Sprintf("%s/z%03d", dir, i), nil, 0600))
	}
	plans, err := loadPlans(s)
	must(err)
	h := plans.handler()
	plan := createTestPlan(t, h, `{"source":"source","sourceKind":"directory"}`)
	snapshot := waitForSnapshot(t, h, plan)
	p := plans.plans[plan]
	state := serveBackup(h, "GET", "/state?plan="+plan, "")
	var data struct{ EntryCopyPoints []entryCopyPoint }
	must(json.Unmarshal(state.Body.Bytes(), &data))
	if len(data.EntryCopyPoints) != 1 {
		t.Fatal("missing point")
	}
	rev := data.EntryCopyPoints[0].Revision
	q := url.Values{"plan": {plan}, "snapshot": {snapshot}, "source": {"source"}, "revision": {rev}, "browse": {"1"}, "folder": {"sub"}, "after": {""}, "compare": {"1"}}
	must(os.WriteFile(dir+"/changed", []byte("longer"), 0600))
	must(os.WriteFile(dir+"/same", []byte("new"), 0600))
	for _, name := range []string{"linked", "gone", "replaced", "pipe"} {
		must(os.Rename(dir+"/"+name, dir+"/old-"+name))
	}
	must(os.Symlink(dir+"/same", dir+"/linked"))
	must(os.Mkdir(dir+"/replaced", 0700))
	must(unix.Mkfifo(dir+"/pipe", 0600))
	fd, err := unix.InotifyInit1(unix.IN_NONBLOCK | unix.IN_CLOEXEC)
	must(err)
	defer unix.Close(fd)
	_, err = unix.InotifyAddWatch(fd, dir, unix.IN_OPEN|unix.IN_ACCESS|unix.IN_MODIFY|unix.IN_CREATE|unix.IN_DELETE|unix.IN_MOVED_FROM|unix.IN_MOVED_TO|unix.IN_ATTRIB)
	must(err)
	const both = "storage.shared.read,background.run"
	get := func(query, grants string, status int, hook func(), cancelled bool) comparedPage {
		t.Helper()
		route := "/restore"
		if strings.Contains(query, "compare=") {
			route = compareInternal
		}
		r := httptest.NewRequest("GET", route+"?"+query, nil)
		r.Header.Set("X-Usecloud-Permissions", grants)
		if cancelled {
			ctx, cancel := context.WithCancel(r.Context())
			cancel()
			r = r.WithContext(ctx)
		}
		w := httptest.NewRecorder()
		var out http.ResponseWriter = w
		if hook != nil {
			out = &entryCopyRecorder{w, hook}
		}
		h.ServeHTTP(out, r)
		if w.Code != status {
			t.Fatalf("%d expected %d: %.100s", w.Code, status, w.Body.String())
		}
		var page comparedPage
		if status != 200 {
			if json.Valid(w.Body.Bytes()) || strings.Contains(w.Body.String(), "currentSize") {
				t.Fatal("leak")
			}
			return page
		}
		must(json.Unmarshal(w.Body.Bytes(), &page))
		if w.Header().Get("Cache-Control") != "no-store" {
			t.Fatal("cacheable")
		}
		return page
	}
	read := func() comparedPage { return get(q.Encode(), both, 200, nil, false) }
	old := httptest.NewRequest("GET", "/restore?"+q.Encode(), nil)
	old.Header.Set("X-Usecloud-Permissions", both)
	denied := httptest.NewRecorder()
	h.ServeHTTP(denied, old)
	if denied.Code != 400 || json.Valid(denied.Body.Bytes()) {
		t.Fatal("old gateway exposed comparison")
	}
	page := read()
	c := page.Comparison
	if c.Plan != plan || c.Snapshot != snapshot || c.Revision != rev || c.Source != "source" || c.Folder != "sub" || c.After != "" || len(page.Entries) != 100 || len(c.Files) != 99 || page.Next == "" {
		t.Fatal("page identity")
	}
	want := map[string]string{".hidden": "same_size", "same": "same_size", "changed": "size_changed", "gone": "missing", "linked": "unknown", "pipe": "unknown", "replaced": "type_changed"}
	for _, f := range c.Files {
		expected, ok := want[f.Name]
		if !ok {
			if !strings.HasPrefix(f.Name, "z") {
				t.Fatal(f)
			}
			expected = "same_size"
		}
		if f.Status != expected {
			t.Fatal(f)
		}
		delete(want, f.Name)
		if size, ok := map[string]int64{"same": 3, ".hidden": 3, "changed": 6}[f.Name]; ok || strings.HasPrefix(f.Name, "z") {
			if f.CurrentSize == nil || *f.CurrentSize != size {
				t.Fatal(f)
			}
		} else if f.CurrentSize != nil {
			t.Fatal("unexpected size")
		}
	}
	if len(want) > 0 {
		t.Fatal(want)
	}
	q.Set("after", page.Next)
	next := read()
	if next.Comparison.After != page.Next || len(next.Comparison.Files) != 9 || next.Next != "" {
		t.Fatal("cursor")
	}
	q.Set("after", "")
	for _, grants := range []string{"background.run", "storage.shared.read", "storage.shared.read.more,background.run"} {
		get(q.Encode(), grants, 403, nil, false)
	}
	for _, extra := range []string{"&folder=else", "&copy=entry", "&pick=same", "&file=.", "&source=other", "&path=x"} {
		get(q.Encode()+extra, both, 400, nil, false)
	}
	q.Set("source", "other")
	get(q.Encode(), both, 409, nil, false)
	q.Set("source", "source")
	q.Set("folder", "../")
	get(q.Encode(), both, 400, nil, false)
	q.Set("folder", "sub")
	get(q.Encode(), both, 408, nil, true)
	legacy := get("plan="+plan+"&snapshot="+snapshot+"&browse=1&folder=sub", "background.run", 200, nil, false)
	if legacy.Comparison.Files != nil || legacy.Next != page.Next {
		t.Fatal("legacy changed")
	}
	var buf [4096]byte
	if _, err := unix.Read(fd, buf[:]); !errors.Is(err, unix.EAGAIN) {
		t.Fatalf("source opened or modified: %v", err)
	}
	payload := filepath.Join(p.data, "payload")
	original, err := os.ReadFile(payload)
	must(err)
	damaged := append([]byte(nil), original...)
	damaged[len(damaged)-1] ^= 1
	must(os.WriteFile(payload, damaged, 0600))
	get(q.Encode(), both, 422, nil, false)
	must(os.WriteFile(payload, original, 0600))
	must(os.Rename(dir, dir+"-old"))
	for _, f := range read().Comparison.Files {
		if f.Status != "unknown" || f.CurrentSize != nil {
			t.Fatal("missing parent", f)
		}
	}
	get(q.Encode(), both, 409, func() { p.mu.Lock(); p.retentionEpoch = ""; p.mu.Unlock() }, false)
	get(q.Encode(), both, 409, nil, false)
}

func TestCompareParentReplacement(t *testing.T) {
	s := newFixture(t)
	if err := os.Mkdir(s.root+"/source", 0700); err != nil {
		t.Fatal(err)
	}
	fd, stamp, err := s.comparisonParent("source")
	if err != nil {
		t.Fatal(err)
	}
	defer unix.Close(fd)
	first := observeFile(fd, "missing")
	if !first.absent {
		t.Fatal("not missing")
	}
	if err := os.Rename(s.root+"/source", s.root+"/old"); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(s.root+"/source", 0700); err != nil {
		t.Fatal(err)
	}
	files := []comparedFile{{Name: "missing", Status: "unknown"}}
	s.confirmPage(t.Context(), "source", stamp, []fileObservation{first}, snapshotPage{Entries: []snapshotEntry{{Name: "missing"}}}, files)
	if files[0].Status != "unknown" {
		t.Fatal(files)
	}
}

func TestCompareLookupFailure(t *testing.T) {
	for _, err := range []error{unix.EXDEV, unix.ELOOP, unix.EACCES, unix.EPERM, unix.ENOTDIR, unix.EIO} {
		if lookupFailure(err) != (fileObservation{}) {
			t.Errorf("expected unknown for %v", err)
		}
	}
}
