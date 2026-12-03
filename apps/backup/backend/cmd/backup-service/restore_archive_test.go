//go:build linux

package main

import (
	"archive/tar"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"testing"
)

func testArchive(t *testing.T, headers []tar.Header) *os.File {
	t.Helper()
	f, err := os.CreateTemp(t.TempDir(), "test.tar")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { f.Close() })
	writer := tar.NewWriter(f)
	for _, header := range headers {
		if err := writer.WriteHeader(&header); err != nil {
			t.Fatal(err)
		}
	}
	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}
	if _, err := f.Seek(0, io.SeekStart); err != nil {
		t.Fatal(err)
	}
	return f
}

func TestSnapshotPaginationAndEmptyFolders(t *testing.T) {
	headers := []tar.Header{{Name: "empty/", Typeflag: tar.TypeDir, Mode: 0700}}
	for n := archivePageSize; n >= 0; n-- {
		headers = append(headers, tar.Header{Name: fmt.Sprintf("f%03d", n), Typeflag: tar.TypeReg, Mode: 0600})
	}
	ctx := context.Background()
	first, err := listSnapshot(ctx, testArchive(t, headers), "", "")
	if err != nil || len(first.Entries) != archivePageSize || first.Entries[0].Name != "empty" || first.Next != "f098" {
		t.Fatalf("unexpected first page: count=%d next=%q (%v)", len(first.Entries), first.Next, err)
	}
	second, err := listSnapshot(ctx, testArchive(t, headers), "", first.Next)
	if err != nil || len(second.Entries) != 2 || second.Entries[0].Name != "f099" || second.Next != "" {
		t.Fatalf("unexpected second page: %+v (%v)", second, err)
	}
	empty, err := listSnapshot(ctx, testArchive(t, headers), "empty", "")
	if err != nil || empty.Entries == nil || len(empty.Entries) != 0 {
		t.Fatalf("expected an explicit empty list: %+v (%v)", empty, err)
	}
	empty, err = listSnapshot(ctx, testArchive(t, nil), "", "")
	if err != nil || empty.Entries == nil || len(empty.Entries) != 0 {
		t.Fatalf("empty archive failed: %+v (%v)", empty, err)
	}
	if _, err := listSnapshot(ctx, testArchive(t, headers), "missing", ""); !errors.Is(err, errArchiveMissing) {
		t.Fatalf("missing folder was treated as empty: %v", err)
	}
}

func TestSnapshotRejectsUnsafeEntriesAndBoundsScan(t *testing.T) {
	for _, header := range []tar.Header{
		{Name: "../outside", Typeflag: tar.TypeReg},
		{Name: "link", Typeflag: tar.TypeSymlink, Linkname: "outside"},
	} {
		if _, err := listSnapshot(context.Background(), testArchive(t, []tar.Header{header}), "", ""); !errors.Is(err, errInvalidArchive) {
			t.Fatalf("unsafe header accepted: %q (%v)", header.Name, err)
		}
	}
	headers := make([]tar.Header, maxArchiveEntries+1)
	for i := range headers {
		headers[i] = tar.Header{Name: fmt.Sprintf("f%05d", i), Typeflag: tar.TypeReg}
	}
	if err := scanSnapshot(context.Background(), testArchive(t, headers), func(string, snapshotEntry, int64) error {
		return nil
	}); !errors.Is(err, errInvalidArchive) {
		t.Fatalf("scan did not enforce its entry limit: %v", err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := listSnapshot(ctx, testArchive(t, nil), "", ""); !errors.Is(err, context.Canceled) {
		t.Fatalf("cancelled scan returned %v", err)
	}
}

func TestScopedSnapshotBrowsingAndFileDownload(t *testing.T) {
	s := newFixture(t)
	if s.engine == "" {
		t.Skip("set USECLOUD_TEST_RESTIC to a verified Restic binary")
	}
	registry, err := loadPlans(s)
	if err != nil {
		t.Fatal(err)
	}
	handler := registry.handler()
	for _, name := range []string{"alpha", "beta"} {
		nested := filepath.Join(s.root, name, "nested")
		if err := os.MkdirAll(nested, 0700); err != nil {
			t.Fatal(err)
		}
		// Put a different file and padding before the requested one.
		if err := os.WriteFile(filepath.Join(nested, "earlier.bin"), make([]byte, 513), 0600); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(nested, "hello.txt"), []byte(name), 0600); err != nil {
			t.Fatal(err)
		}
	}
	alpha := createTestPlan(t, handler, `{"source":"alpha","sourceKind":"directory"}`)
	beta := createTestPlan(t, handler, `{"source":"beta","sourceKind":"directory"}`)
	alphaPoint := waitForSnapshot(t, handler, alpha)
	betaPoint := waitForSnapshot(t, handler, beta)

	if err := os.WriteFile(filepath.Join(s.root, "alpha", "nested", "hello.txt"), []byte("changed"), 0600); err != nil {
		t.Fatal(err)
	}
	for _, fixture := range []struct{ id, point, payload string }{{alpha, alphaPoint, "alpha"}, {beta, betaPoint, "beta"}} {
		query := url.Values{"plan": {fixture.id}, "snapshot": {fixture.point}}
		root := serveBackup(handler, "GET", "/restore?"+query.Encode()+"&browse=1", "")
		var page snapshotPage
		if err := json.Unmarshal(root.Body.Bytes(), &page); err != nil || root.Code != 200 || len(page.Entries) != 1 || !page.Entries[0].Directory {
			t.Fatalf("root browse: %d, %s", root.Code, root.Body)
		}
		listing := serveBackup(handler, "GET", "/restore?"+query.Encode()+"&browse=1&folder=nested", "")
		if err := json.Unmarshal(listing.Body.Bytes(), &page); err != nil || listing.Code != 200 || len(page.Entries) != 2 || page.Entries[1].Name != "hello.txt" {
			t.Fatalf("nested browse: %d, %s", listing.Code, listing.Body)
		}
		file := serveBackup(handler, "GET", "/restore?"+query.Encode()+"&file=nested%2Fhello.txt", "")
		if file.Code != http.StatusOK || file.Body.String() != fixture.payload || file.Header().Get("Content-Disposition") != "attachment; filename=hello.txt" {
			t.Fatalf("selected download: %d %q", file.Code, file.Body)
		}
		full := serveBackup(handler, "GET", "/restore?"+query.Encode(), "")
		if full.Code != http.StatusOK || full.Header().Get("Content-Disposition") != "attachment; filename="+fixture.payload+".tar" {
			t.Fatalf("full archive no longer works: %d", full.Code)
		}
		for suffix, status := range map[string]int{
			"&file=..%2Fhello.txt": 400, "&file=%ZZ": 400, "&file=nested": 404,
			"&browse=1&folder=absent": 404, "&browse=1&file=nested%2Fhello.txt": 400,
		} {
			if got := serveBackup(handler, "GET", "/restore?"+query.Encode()+suffix, ""); got.Code != status {
				t.Fatalf("unexpected status for %s: %d", suffix, got.Code)
			}
		}
	}
	for _, suffix := range []string{"&browse=1", "&file=nested%2Fhello.txt"} {
		if got := serveBackup(handler, "GET", "/restore?plan="+beta+"&snapshot="+alphaPoint+suffix, ""); got.Code != 404 {
			t.Fatalf("cross-plan snapshot returned %d", got.Code)
		}
	}
	repository := filepath.Join(s.data, "plans", alpha, "repository")
	if err := os.Rename(repository, repository+"-unavailable"); err != nil {
		t.Fatal(err)
	}
	if got := serveBackup(handler, "GET", "/restore?plan="+alpha+"&snapshot="+alphaPoint+"&browse=1", ""); got.Code != 500 {
		t.Fatalf("unavailable archive returned %d", got.Code)
	}

}
