//go:build linux

package main

import (
	"archive/tar"
	"bytes"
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
)

// Simulate the reviewed state changing after staging, when the handler
// prepares its first response header. No sleeps or production test hooks.
type entryCopyRecorder struct {
	*httptest.ResponseRecorder
	beforeHeader func()
}

func (w *entryCopyRecorder) Header() http.Header {
	if w.beforeHeader != nil {
		w.beforeHeader()
		w.beforeHeader = nil
	}
	return w.ResponseRecorder.Header()
}

func TestEntryCopy(t *testing.T) {
	s := newFixture(t)
	s.engine = filepath.Join(s.data, "fixture")
	write := func(path string, data []byte) {
		t.Helper()
		if err := os.WriteFile(path, data, 0700); err != nil {
			t.Fatal(err)
		}
	}
	write(s.engine, []byte(contentFixture))
	src := filepath.Join(s.root, "source", "sub", "b & c")
	if err := os.MkdirAll(filepath.Dir(src), 0700); err != nil {
		t.Fatal(err)
	}
	saved := []byte("then\x00\xff")
	write(src, saved)
	write(filepath.Join(s.root, "source", "z"), []byte("other"))
	plans, err := loadPlans(s)
	if err != nil {
		t.Fatal(err)
	}
	h := plans.handler()
	plan := createTestPlan(t, h, `{"source":"source","sourceKind":"directory"}`)
	id := waitForSnapshot(t, h, plan)
	write(src, []byte("now"))
	p := plans.plans[plan]
	state := func() string {
		t.Helper()
		r := serveBackup(h, "GET", "/state?plan="+plan, "")
		var out struct {
			Points []entryCopyPoint `json:"entryCopyPoints"`
		}
		if json.Unmarshal(r.Body.Bytes(), &out) != nil || r.Code != 200 || strings.Contains(r.Body.String(), "contentSHA256") || strings.Contains(r.Body.String(), "copySnapshots") {
			t.Fatal("state disclosure")
		}
		if len(out.Points) == 0 {
			return ""
		}
		if len(out.Points) != 1 || out.Points[0].Snapshot != id || len(out.Points[0].Revision) != 64 {
			t.Fatal("bad revision")
		}
		return out.Points[0].Revision
	}
	q := url.Values{"plan": {plan}, "snapshot": {id}, "source": {"source"}, "revision": {state()}, "copy": {"entry"}, "file": {"."}, "entry": {"sub/b & c"}, "size": {"6"}}
	read := func(route string, code int, want []byte) {
		t.Helper()
		r := serveBackup(h, "GET", "/restore?"+route, "")
		sum := r.Header().Get("X-Usecloud-Copy-SHA256")
		if r.Code != code {
			t.Fatalf("got %d want %d", r.Code, code)
		}
		if code != 200 {
			if sum != "" || r.Header().Get("Content-Disposition") != "" || bytes.Contains(r.Body.Bytes(), saved) {
				t.Fatal("partial response")
			}
			return
		}
		if !bytes.Equal(r.Body.Bytes(), want) || r.Header().Get("Content-Length") != fmt.Sprint(len(want)) || sum != fmt.Sprintf("%x", sha256.Sum256(append([]byte("usecloud-copy-v1\x00"), want...))) {
			t.Fatal("incorrect transfer")
		}
	}
	read(q.Encode(), 200, saved)
	stale := &entryCopyRecorder{httptest.NewRecorder(), func() {
		p.mu.Lock()
		p.retentionEpoch = ""
		p.mu.Unlock()
	}}
	h.ServeHTTP(stale, httptest.NewRequest("GET", "/restore?"+q.Encode(), nil))
	if stale.Code != 409 || stale.Result().Header.Get("X-Usecloud-Copy-SHA256") != "" || bytes.Contains(stale.Body.Bytes(), saved) {
		t.Fatal("stale response published")
	}
	q.Set("revision", state())
	req := httptest.NewRequest("GET", "/restore?"+q.Encode(), nil)
	req.Header.Set("Range", "bytes=0-1")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, req)
	if w.Code != 400 {
		t.Fatal("partial copy accepted")
	}
	if validSnapshotPath(q.Get("file")) {
		t.Fatal("legacy download fallback")
	}
	read(q.Encode(), 200, saved)
	for _, suffix := range []string{"&file=x", "&snapshot=x", "&pick=x", "&entry=a", "&trial=1", "&plan=x", "&size=6", "&revision=x", "&extra=x"} {
		read(q.Encode()+suffix, 400, nil)
	}
	for _, bad := range []string{"", "../x", "/abs", "a//b", "./x", "a\\b", "sub/%2e", "sub/.upload-x", "sub/x\n", "sub/" + strings.Repeat("x", 256)} {
		q.Set("entry", bad)
		read(q.Encode(), 400, nil)
	}
	q.Set("entry", "sub/b & c")
	for _, tc := range []struct {
		k, v string
		code int
	}{
		{"file", "sub/b", 400}, {"copy", "1", 400}, {"size", "06", 400}, {"size", "5", 409}, {"entry", "sub", 404}, {"entry", "missing", 404}, {"snapshot", "other", 409}, {"source", "other", 409}, {"plan", "unknown", 404}, {"revision", strings.Repeat("a", 64), 409},
	} {
		old := q.Get(tc.k)
		q.Set(tc.k, tc.v)
		read(q.Encode(), tc.code, nil)
		q.Set(tc.k, old)
	}
	payload := filepath.Join(p.data, "payload")
	raw, err := os.ReadFile(payload)
	if err != nil {
		t.Fatal(err)
	}
	damaged := bytes.Replace(raw, []byte("other"), []byte("OTHER"), 1)
	if bytes.Equal(raw, damaged) {
		t.Fatal("missing sibling")
	}
	write(payload, damaged)
	read(q.Encode(), 422, nil)
	for _, scenario := range []string{"duplicate", "alias", "parent", "symlink", "trailing", "limit", "oversize"} {
		t.Run(scenario, func(t *testing.T) {
			var buf bytes.Buffer
			tw := tar.NewWriter(&buf)
			add := func(name string, kind byte, data []byte) {
				hdr := &tar.Header{Name: name, Typeflag: kind, Mode: 0600, Size: int64(len(data))}
				if err := tw.WriteHeader(hdr); err != nil {
					t.Fatal(err)
				}
				if _, err := tw.Write(data); err != nil {
					t.Fatal(err)
				}
			}
			add("sub", tar.TypeDir, nil)
			data := saved
			if scenario == "limit" || scenario == "oversize" {
				n := copyLimit
				if scenario == "oversize" {
					n++
				}
				data = make([]byte, n)
			}
			add("sub/b & c", tar.TypeReg, data)
			switch scenario {
			case "duplicate":
				add("sub/b & c", tar.TypeReg, nil)
			case "alias":
				add("sub/B & c", tar.TypeReg, nil)
			case "parent":
				add("SUB", tar.TypeDir, nil)
			case "symlink":
				add("bad", tar.TypeSymlink, nil)
			}
			if err := tw.Close(); err != nil {
				t.Fatal(err)
			}
			if scenario == "trailing" {
				buf.WriteByte(1)
			}
			write(payload, buf.Bytes())
			digest := fmt.Sprintf("%x", sha256.Sum256(buf.Bytes()))
			p.mu.Lock()
			p.state.Jobs[0].ContentSHA256 = &digest
			p.mu.Unlock()
			read(q.Encode(), 409, nil)
			q.Set("revision", state())
			q.Set("size", fmt.Sprint(len(data)))
			switch scenario {
			case "limit":
				read(q.Encode(), 200, data)
			case "oversize":
				read(q.Encode(), 413, nil)
			default:
				read(q.Encode(), 422, nil)
			}
		})
	}
	p.mu.Lock()
	p.state.Jobs = append(p.state.Jobs, p.state.Jobs[0])
	p.mu.Unlock()
	if state() != "" {
		t.Fatal("duplicate snapshot")
	}
	read(q.Encode(), 409, nil)
	p.mu.Lock()
	p.state.Jobs = p.state.Jobs[:1]
	p.state.Jobs[0].Status = "failed"
	p.mu.Unlock()
	if state() != "" {
		t.Fatal("failed backup offered")
	}
	read(q.Encode(), 409, nil)
	p.mu.Lock()
	p.state.Jobs[0].Status = "succeeded"
	p.state.Jobs[0].ContentSHA256 = nil
	p.mu.Unlock()
	if state() != "" {
		t.Fatal("legacy offered")
	}
	read(q.Encode(), 409, nil)
	if got, err := os.ReadFile(src); err != nil || string(got) != "now" {
		t.Fatal("changed source")
	}
}
