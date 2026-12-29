//go:build linux

package main

import (
	"archive/tar"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"golang.org/x/sys/unix"
)

func TestVerifyPageFile(t *testing.T) {
	s := newFixture(t)
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	s.engine = filepath.Join(s.data, "fixture")
	must(os.WriteFile(s.engine, []byte(contentFixture), 0700))
	dir := filepath.Join(s.root, "docs", "sub")
	must(os.MkdirAll(dir+"/folder", 0700))
	write := func(name, data string) { must(os.WriteFile(dir+"/"+name, []byte(data), 0600)) }
	for _, name := range []string{"a", "b", "link", "pipe", "gone", "dir", "Case", "case", "short"} {
		write(name, "old")
	}
	write("sibling", "SIBLING")
	write("zero", "")
	write("edge", "")
	write("large", "")
	must(os.Truncate(dir+"/edge", copyLimit))
	must(os.Truncate(dir+"/large", copyLimit+1))
	plans, err := loadPlans(s)
	must(err)
	h := plans.handler()
	plan := createTestPlan(t, h, `{"source":"docs","sourceKind":"directory"}`)
	id := waitForSnapshot(t, h, plan)
	p := plans.plans[plan]
	p.mu.Lock()
	rev := p.entryCopyPoints()[0].Revision
	p.mu.Unlock()
	write("b", "new")
	write("short", "x")
	for _, name := range []string{"link", "pipe", "gone", "dir"} {
		must(os.Remove(dir + "/" + name))
	}
	must(os.Symlink("a", dir+"/link"))
	must(unix.Mkfifo(dir+"/pipe", 0600))
	must(os.Mkdir(dir+"/dir", 0700))
	const grants = "storage.shared.read,background.run"
	q := url.Values{"compare": {"1"}, "browse": {"1"}, "folder": {"sub"}, "plan": {plan}, "snapshot": {id}, "revision": {rev}, "source": {"docs"}}
	run := func(name, grant string, code int, status string, hook func(), cancelled bool) {
		t.Helper()
		q.Set("verify", name)
		r := httptest.NewRequest("GET", compareInternal+"?"+q.Encode(), nil)
		r.Header.Set("X-Usecloud-Permissions", grant)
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
		if w.Code != code || w.Header().Get("Content-Disposition") != "" {
			t.Fatalf("%q: got %d want %d %.120s", name, w.Code, code, w.Body.String())
		}
		if code != 200 {
			if json.Valid(w.Body.Bytes()) || strings.Contains(w.Body.String(), "observedAt") {
				t.Fatal("leak")
			}
			return
		}
		var v contentObservation
		must(json.Unmarshal(w.Body.Bytes(), &v))
		want := contentObservation{plan, id, "docs", rev, "sub", q.Get("after"), name, status, v.ObservedAt}
		_, err := time.Parse(time.RFC3339Nano, v.ObservedAt)
		must(err)
		wire, err := json.Marshal(want)
		must(err)
		if !bytes.Equal(w.Body.Bytes(), wire) || w.Header().Get("Cache-Control") != "no-store" {
			t.Fatal(w.Body.String())
		}
	}
	for _, name := range []string{"a", "zero", "edge"} {
		run(name, grants, 200, "match", nil, false)
	}
	q.Set("after", "a")
	run("b", grants, 200, "different", nil, false)
	run("a", grants, 422, "", nil, false)
	q.Del("after")
	for _, name := range []string{"link", "gone", "pipe", "dir", "short"} {
		run(name, grants, 200, "unknown", nil, false)
	}
	for _, name := range []string{"Case", "large", "folder", "absent"} {
		run(name, grants, 422, "", nil, false)
	}
	for _, name := range []string{"", "../a", "sub/a", ".upload-a", "a%", "/"} {
		run(name, grants, 400, "", nil, false)
	}
	for _, grant := range []string{"storage.shared.read", "background.run"} {
		run("a", grant, 403, "", nil, false)
	}
	run("a", grants, 408, "", nil, true)
	payload := filepath.Join(p.data, "payload")
	raw, err := os.ReadFile(payload)
	must(err)
	damaged := bytes.Replace(raw, []byte("SIBLING"), []byte("DAMAGED"), 1)
	if bytes.Equal(raw, damaged) {
		t.Fatal("missing sibling")
	}
	must(os.WriteFile(payload, damaged, 0600))
	run("a", grants, 422, "", nil, false)
	// Even a matching whole-archive digest cannot authorize malformed entries.
	for _, kind := range []byte{tar.TypeReg, tar.TypeSymlink, tar.TypeFifo} {
		var buf bytes.Buffer
		tw := tar.NewWriter(&buf)
		must(tw.WriteHeader(&tar.Header{Name: "sub", Typeflag: tar.TypeDir}))
		must(tw.WriteHeader(&tar.Header{Name: "sub/a", Typeflag: tar.TypeReg, Size: 3}))
		_, err = tw.Write([]byte("old"))
		must(err)
		must(tw.WriteHeader(&tar.Header{Name: "sub/a", Typeflag: kind}))
		must(tw.Close())
		must(os.WriteFile(payload, buf.Bytes(), 0600))
		digest := fmt.Sprintf("%x", sha256.Sum256(buf.Bytes()))
		p.mu.Lock()
		p.state.Jobs[0].ContentSHA256 = &digest
		rev = p.entryCopyPoints()[0].Revision
		p.mu.Unlock()
		q.Set("revision", rev)
		run("a", grants, 422, "", nil, false)
	}
	must(os.WriteFile(payload, raw, 0600))
	original := fmt.Sprintf("%x", sha256.Sum256(raw))
	p.mu.Lock()
	p.state.Jobs[0].ContentSHA256 = &original
	rev = p.entryCopyPoints()[0].Revision
	p.mu.Unlock()
	q.Set("revision", rev)
	run("a", grants, 200, "match", nil, false)
	run("a", grants, 409, "", func() { p.mu.Lock(); p.retentionEpoch = ""; p.mu.Unlock() }, false)
	run("a", grants, 409, "", nil, false)
}

type verificationReader func([]byte) (int, error)

func (f verificationReader) Read(b []byte) (int, error) { return f(b) }

func TestVerificationRaces(t *testing.T) {
	for _, change := range []string{"file", "parent", "rewrite", "cancel", "short", "growth"} {
		t.Run(change, func(t *testing.T) {
			s := newFixture(t)
			dir := filepath.Join(s.root, "docs")
			must := func(err error) {
				if err != nil {
					t.Fatal(err)
				}
			}
			must(os.Mkdir(dir, 0700))
			must(os.WriteFile(dir+"/a", []byte("abc"), 0600))
			ctx, cancel := context.WithCancel(t.Context())
			defer cancel()
			read := verificationReader(func(b []byte) (int, error) {
				switch change {
				case "file":
					must(os.Rename(dir+"/a", dir+"/other"))
					must(os.WriteFile(dir+"/a", []byte("abc"), 0600))
				case "parent":
					must(os.Rename(dir, dir+"2"))
					must(os.Mkdir(dir, 0700))
					must(os.Link(dir+"2/a", dir+"/a"))
				case "rewrite":
					must(os.WriteFile(dir+"/a", []byte("xyz"), 0600))
				case "cancel":
					cancel()
				case "short":
					return copy(b, "ab"), io.EOF
				case "growth":
					return copy(b, "abcd"), io.EOF
				}
				return copy(b, "abc"), io.EOF
			})
			if got := s.compareContent(ctx, "docs", "a", read, 3); got != "unknown" {
				t.Fatal(got)
			}
		})
	}
}
