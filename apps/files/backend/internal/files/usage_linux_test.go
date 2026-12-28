package files

import (
	"context"
	"encoding/json"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strconv"
	"strings"
	"testing"

	"golang.org/x/sys/unix"
)

func usageRequest(t *testing.T, s *Service, query string, status int) usageResult {
	t.Helper()
	r := httptest.NewRequest("GET", "/folder-usage?"+query, nil)
	r.Header.Set("X-Usecloud-User", "tester")
	r.Header.Set("X-Usecloud-Permissions", "storage.shared.read")
	w := httptest.NewRecorder()
	s.Handler().ServeHTTP(w, r)
	if w.Code != status || w.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("%s: %d %s", query, w.Code, w.Body.String())
	}
	var result usageResult
	if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	if !result.Complete && strings.Contains(w.Body.String(), `"totals":`) {
		t.Fatal("incomplete response included totals")
	}
	if result.Complete != (result.Totals != nil) || (!result.Complete && status == 200 && result.Reason == "") {
		t.Fatal(result)
	}
	return result
}

func TestFolderUsage(t *testing.T) {
	s, root := service(t)
	s.Writable = false
	for _, name := range []string{"p/a/sub", "p/b", "p/empty", "p/.hidden", "p/.upload-internal"} {
		if err := os.MkdirAll(filepath.Join(root, name), 0700); err != nil {
			t.Fatal(err)
		}
	}
	for _, name := range []string{"p/a/sub/file", "p/b/file", "p/.hidden/file", "p/.upload-internal/file", "p/.upload-test", "p/.dot"} {
		if err := os.WriteFile(filepath.Join(root, name), []byte("abc"), 0600); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Link(root+"/p/b/file", root+"/p/b/link"); err != nil {
		t.Fatal(err)
	}
	before := treeChanges(t, root)
	got := usageRequest(t, s, "path=p", 200)
	if got.Hidden || got.Path != "p" || !reflect.DeepEqual(got.Totals, &usageTotals{9, 3, 4, []usageChild{{"b", 6}, {"a", 3}, {"empty", 0}}}) {
		t.Fatalf("%+v %+v", got, got.Totals)
	}
	all := usageRequest(t, s, "path=p&hidden=1", 200)
	if !all.Hidden || !all.Complete || all.Totals.Bytes != 15 || all.Totals.Files != 5 || all.Totals.Folders != 5 {
		t.Fatal(all)
	}
	if !reflect.DeepEqual(usageRequest(t, s, "path=p/empty", 200).Totals, &usageTotals{Largest: []usageChild{}}) {
		t.Fatal("empty")
	}
	for _, q := range []string{"", "path=", "path=.", "path=/", "path=../a", "path=p%2F..", "path=p&path=q", "path=p&root=family", "path=p/.hidden", "path=p/.upload-internal&hidden=1", "path=p&hidden=true", "path=%zz"} {
		usageRequest(t, s, q, 400)
	}
	usageRequest(t, s, "path=p/b/file", 400)
	usageRequest(t, s, "path=missing", 404)
	s.usageSlot <- struct{}{}
	usageRequest(t, s, "path=p", 429)
	<-s.usageSlot
	if !reflect.DeepEqual(before, treeChanges(t, root)) {
		t.Fatal("tree changed")
	}
}

func treeChanges(t *testing.T, root string) map[string]unix.Timespec {
	t.Helper()
	result := map[string]unix.Timespec{}
	err := filepath.Walk(root, func(name string, _ os.FileInfo, err error) error {
		if err != nil {
			return err
		}
		var st unix.Stat_t
		if err := unix.Lstat(name, &st); err != nil {
			return err
		}
		result[name] = st.Ctim
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return result
}

func TestFolderUsageIncomplete(t *testing.T) {
	s, root := service(t)
	for _, name := range []string{"links", "fifo", "bad", "ok", "deep" + strings.Repeat("/x", usageDepth+1)} {
		if err := os.MkdirAll(root+"/"+name, 0700); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Symlink(t.TempDir(), root+"/links/outside"); err != nil {
		t.Fatal(err)
	}
	if err := unix.Mkfifo(root+"/fifo/pipe", 0600); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"bad/%", "ok/file"} {
		if err := os.WriteFile(root+"/"+name, []byte("x"), 0600); err != nil {
			t.Fatal(err)
		}
	}
	for path, reason := range map[string]string{"links": "unsupported", "fifo": "unsupported", "bad": "unavailable", "deep": "limit"} {
		got := usageRequest(t, s, "path="+path, 200)
		if got.Reason != reason || got.Complete {
			t.Fatal(path, got)
		}
	}
	usageRequest(t, s, "path=links/outside", 400)
	dir, err := s.open("ok", unix.O_RDONLY|unix.O_DIRECTORY, 0)
	if err != nil {
		t.Fatal(err)
	}
	defer dir.Close()
	scan := usageScan{svc: s, left: 1, pathBudget: 100}
	if reason := scan.walk(t.Context(), dir, "ok", 0); reason != "" {
		t.Fatal(reason)
	}
	if err := os.WriteFile(root+"/ok/file", []byte("longer"), 0600); err != nil {
		t.Fatal(err)
	}
	if scan.recheck(t.Context()) != "changed" {
		t.Fatal("missed changed file")
	}
	scan.Bytes = usageMaxBytes
	if scan.visit(t.Context(), "ok/file", "file", 0) != "limit" {
		t.Fatal("overflow")
	}
	if _, err := dir.Seek(0, 0); err != nil {
		t.Fatal(err)
	}
	if scan.walk(t.Context(), dir, "ok", 0) != "limit" {
		t.Fatal("entry limit")
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if scan.recheck(ctx) != "timeout" {
		t.Fatal("cancelled recheck")
	}
}

func TestFolderUsageCancelReleasesSlot(t *testing.T) {
	s, root := service(t)
	if err := os.Mkdir(root+"/ok", 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(root+"/ok/file", []byte("abc"), 0600); err != nil {
		t.Fatal(err)
	}
	before := treeChanges(t, root)
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	r := httptest.NewRequestWithContext(ctx, "GET", "/folder-usage?path=ok", nil)
	r.Header.Set("X-Usecloud-User", "tester")
	r.Header.Set("X-Usecloud-Permissions", "storage.shared.read")
	w := httptest.NewRecorder()
	s.Handler().ServeHTTP(w, r)
	if w.Code != 408 || strings.Contains(w.Body.String(), "totals") {
		t.Fatal(w)
	}
	got := usageRequest(t, s, "path=ok", 200)
	if !got.Complete || got.Totals.Files != 1 || got.Totals.Bytes != 3 {
		t.Fatalf("next request: %+v", got)
	}
	if !reflect.DeepEqual(before, treeChanges(t, root)) {
		t.Fatal("tree changed")
	}
}

func TestFolderUsageRankingAndGrants(t *testing.T) {
	s, root := service(t)
	for _, name := range []string{"f", "c", "b", "a", "e", "d"} {
		if err := os.MkdirAll(root+"/p/"+name, 0700); err != nil {
			t.Fatal(err)
		}
	}
	got := usageRequest(t, s, "path=p&hidden=0", 200)
	if !got.Complete || got.Totals.Folders != 6 || !reflect.DeepEqual(got.Totals.Largest, []usageChild{{"a", 0}, {"b", 0}, {"c", 0}, {"d", 0}, {"e", 0}}) {
		t.Fatal(got)
	}
	for user, want := range map[string]int{"": 401, "tester": 403} {
		r := httptest.NewRequest("GET", "/folder-usage?path=p", nil)
		r.Header.Set("X-Usecloud-User", user)
		r.Header.Set("X-Usecloud-Permissions", "storage.shared.write")
		w := httptest.NewRecorder()
		s.Handler().ServeHTTP(w, r)
		if w.Code != want || strings.Contains(w.Body.String(), "totals") {
			t.Fatal(w)
		}
	}
}

func TestFolderUsageDirectoryReplacement(t *testing.T) {
	s, root := service(t)
	for _, name := range []string{"selected", "replacement"} {
		if err := os.Mkdir(root+"/"+name, 0700); err != nil {
			t.Fatal(err)
		}
	}
	// Both trees have exactly the same file inode. Only the directory stamp
	// distinguishes them, even on filesystems with coarse timestamps.
	if err := os.WriteFile(root+"/selected/file", []byte("abc"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.Link(root+"/selected/file", root+"/replacement/file"); err != nil {
		t.Fatal(err)
	}
	before := treeChanges(t, root)
	dir, err := s.open("selected", unix.O_RDONLY|unix.O_DIRECTORY, 0)
	if err != nil {
		t.Fatal(err)
	}
	defer dir.Close()
	scan := usageScan{svc: s, left: usageEntries, pathBudget: 2 << 20}
	if reason := scan.walk(t.Context(), dir, "selected", 0); reason != "" || scan.Bytes != 3 {
		t.Fatalf("walk: %q, %d", reason, scan.Bytes)
	}
	if !reflect.DeepEqual(before, treeChanges(t, root)) {
		t.Fatal("walk changed tree")
	}
	if err := os.Rename(root+"/selected", root+"/moved"); err != nil {
		t.Fatal(err)
	}
	if err := os.Rename(root+"/replacement", root+"/selected"); err != nil {
		t.Fatal(err)
	}
	after := treeChanges(t, root)
	if reason := scan.recheck(t.Context()); reason != "changed" {
		t.Fatalf("replacement accepted: %q", reason)
	}
	if !reflect.DeepEqual(after, treeChanges(t, root)) {
		t.Fatal("recheck changed tree")
	}
}

func TestFolderUsagePathBudget(t *testing.T) {
	s, root := service(t)
	// 600 entries of >3600 bytes each exhaust the path budget, while
	// remaining well within the entry, depth and individual path limits.
	name := "p" + strings.Repeat("/"+strings.Repeat("x", 240), 15)
	if err := os.MkdirAll(root+"/"+name, 0700); err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 600; i++ {
		if err := os.WriteFile(root+"/"+name+"/"+strconv.Itoa(i), nil, 0600); err != nil {
			t.Fatal(err)
		}
	}
	before := treeChanges(t, root)
	got := usageRequest(t, s, "path=p", 200)
	if got.Complete || got.Reason != "limit" || got.Totals != nil {
		t.Fatal(got)
	}
	if !reflect.DeepEqual(before, treeChanges(t, root)) {
		t.Fatal("tree changed")
	}
}
