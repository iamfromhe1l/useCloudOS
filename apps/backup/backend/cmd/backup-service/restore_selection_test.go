//go:build linux

package main

import (
	"archive/tar"
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestSelectionDownload(t *testing.T) {
	s := newFixture(t)
	s.engine = filepath.Join(s.data, "fixture")
	write := func(name, content string) {
		t.Helper()
		if err := os.WriteFile(name, []byte(content), 0700); err != nil {
			t.Fatal(err)
		}
	}
	write(s.engine, contentFixture)
	source := filepath.Join(s.root, "source")
	if err := os.MkdirAll(filepath.Join(source, "sub"), 0700); err != nil {
		t.Fatal(err)
	}
	write(filepath.Join(source, "a"), "saved")
	write(filepath.Join(source, "sub", "b & c"), "\x00\xff")
	write(filepath.Join(source, "other"), "omitted")
	registry, err := loadPlans(s)
	if err != nil {
		t.Fatal(err)
	}
	h := registry.handler()
	plan := createTestPlan(t, h, `{"source":"source","sourceKind":"directory"}`)
	id := waitForSnapshot(t, h, plan)
	write(filepath.Join(source, "a"), "changed")
	base := "/restore?plan=" + plan + "&snapshot=" + id + "&file=."
	selected := base + "&pick=a&pick=" + url.QueryEscape("sub/b & c")
	check := func() {
		t.Helper()
		res := serveBackup(h, "GET", selected, "")
		if res.Code != 200 || !strings.Contains(res.Header().Get("Content-Disposition"), "selected-files.tar") {
			t.Fatalf("%d %v", res.Code, res.Header())
		}
		want := map[string]string{"a": "saved", "sub/b & c": "\x00\xff"}
		reader := tar.NewReader(res.Body)
		for {
			entry, err := reader.Next()
			if err == io.EOF {
				break
			}
			if err != nil {
				t.Fatal(err)
			}
			data, err := io.ReadAll(reader)
			expected, ok := want[entry.Name]
			if err != nil || !ok || string(data) != expected || entry.Mode != 0600 || entry.Typeflag != tar.TypeReg {
				t.Fatal(entry, err)
			}
			delete(want, entry.Name)
		}
		if len(want) != 0 {
			t.Fatal(want)
		}
	}
	check()
	reject := func(route string, code int) {
		t.Helper()
		res := serveBackup(h, "GET", route, "")
		if res.Code != code || res.Header().Get("Content-Disposition") != "" || bytes.Contains(res.Body.Bytes(), []byte("saved")) {
			t.Fatal(route[:min(len(route), 100)], res.Code)
		}
	}
	for _, suffix := range []string{"", "&pick=", "&pick=../x", "&pick=/a", "&pick=b%5Cc", "&pick=a%00", "&pick=a&pick=A", "&pick=a&pick=a", "&pick=a&snapshot=other", "&pick=a&plan=other", "&pick=a&trial=1", "&pick=a&browse=1", "&pick=a&file=a", "&pick=" + strings.Repeat("a", 8192)} {
		reject(base+suffix, 400)
	}
	many := base
	for i := 0; i <= maxSelectionFiles; i++ {
		many += fmt.Sprintf("&pick=%d", i)
	}
	reject(many, 400)
	reject(base+"&pick=a&pick=missing", 404)
	reject(base+"&pick=a&pick=sub", 422)
	svc := registry.plans[plan]
	payload := filepath.Join(svc.data, "payload")
	data, err := os.ReadFile(payload)
	if err != nil {
		t.Fatal(err)
	}
	write(payload, strings.Replace(string(data), "omitted", "mutated", 1))
	reject(selected, 422)
	svc.mu.Lock()
	svc.state.Jobs[0].ContentSHA256 = nil
	svc.mu.Unlock()
	check()
	if data, err := os.ReadFile(filepath.Join(source, "a")); err != nil || string(data) != "changed" {
		t.Fatal("source changed")
	}
}

func TestSelectionValidation(t *testing.T) {
	for _, scenario := range []string{"symlink", "duplicate", "oversize", "truncated", "cancelled"} {
		t.Run(scenario, func(t *testing.T) {
			f, err := os.CreateTemp(t.TempDir(), "fixture")
			if err != nil {
				t.Fatal(err)
			}
			defer f.Close()
			tw := tar.NewWriter(f)
			for _, name := range []string{"a", "b"} {
				header := &tar.Header{Name: name, Typeflag: tar.TypeReg, Size: 1}
				if name == "b" {
					switch scenario {
					case "symlink":
						header.Typeflag = tar.TypeSymlink
						header.Linkname = "a"
						header.Size = 0
					case "duplicate":
						header.Name = "a"
					case "oversize":
						header.Size = maxSelectionBytes
					}
				}
				if err := tw.WriteHeader(header); err != nil {
					t.Fatal(err)
				}
				if _, err := tw.Write(make([]byte, header.Size)); err != nil {
					t.Fatal(err)
				}
			}
			if scenario != "truncated" {
				if err := tw.Close(); err != nil {
					t.Fatal(err)
				}
			}
			if _, err := f.Seek(0, 0); err != nil {
				t.Fatal(err)
			}
			ctx, cancel := context.WithCancel(t.Context())
			defer cancel()
			if scenario == "cancelled" {
				cancel()
			}
			result, err := selectedArchive(ctx, f, []string{"a", "b"})
			if result != nil || (scenario == "cancelled" && !errors.Is(err, context.Canceled)) || (scenario != "cancelled" && !errors.Is(err, errInvalidArchive)) {
				t.Fatal(err)
			}
		})
	}
}

func TestSelectionSimpleFold(t *testing.T) {
	for _, tc := range []struct {
		first, second string
		allowed       bool
	}{
		{"K.txt", "K.txt", false},
		{"K.txt", "Kxtxt", true},
		{"ſ", "S", false},
		{"ß", "SS", true},
		{"a[1]", "A[1]", false},
		{"a[1]", "a1", true},
	} {
		q := url.Values{"plan": {"p"}, "snapshot": {"s"}, "file": {"."}, "pick": {tc.first, tc.second}}
		if validSelection(q) != tc.allowed {
			t.Errorf("unexpected comparison: %q and %q", tc.first, tc.second)
		}
	}
}
