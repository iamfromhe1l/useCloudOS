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

func searchFixture(t *testing.T, data []byte) (*service, url.Values) {
	t.Helper()
	s, p := diffFixture(t, data, diffTar(t, 1, "other=private"))
	return s, url.Values{"plan": {legacyPlanID}, "source": {"albums"}, "snapshot": {"a"}, "revision": {p.Get("fromRevision")}, "file": {"."}, "pick": {"."}, "search": {"1"}, "q": {"private"}}
}
func searchRequest(q url.Values) *http.Request {
	r := diffRequest(q)
	r.URL.Path = searchInternal
	r.RequestURI = r.URL.RequestURI()
	return r
}
func checkSearch(t *testing.T, s *service, r *http.Request, status int) searchResult {
	t.Helper()
	w := httptest.NewRecorder()
	s.handler().ServeHTTP(w, r)
	if w.Code != status || w.Header().Get("Content-Disposition") != "" {
		t.Fatalf("want %d got %d %.120s", status, w.Code, w.Body.String())
	}
	var d searchResult
	if status != 200 {
		if strings.ContainsAny(w.Body.String(), "{}") || strings.Contains(w.Body.String(), "private") || w.Body.Len() > 100 {
			t.Fatal("partial response")
		}
		return d
	}
	if err := json.Unmarshal(w.Body.Bytes(), &d); err != nil {
		t.Fatal(err)
	}
	canonical, _ := json.Marshal(d)
	q := r.URL.Query()
	if !bytes.Equal(canonical, w.Body.Bytes()) || !d.Complete || d.Matches == nil || d.Query != q.Get("q") || d.Plan != q.Get("plan") || d.Snapshot != q.Get("snapshot") || d.Revision != q.Get("revision") || d.Source != q.Get("source") || w.Header().Get("Cache-Control") != "no-store" || w.Header().Get("Content-Type") != "application/json" || w.Header().Get("Content-Length") != fmt.Sprint(len(canonical)) {
		t.Fatal("invalid response")
	}
	return d
}
func TestSnapshotSearch(t *testing.T) {
	s, q := searchFixture(t, diffTar(t, 1, "Семья", "Семья/Отчёт 2026.pdf=private", "Архив", "Архив/Отчёт 2026.pdf=", "empty", "K.txt=x"))
	before, _ := json.Marshal(s.state)
	for term, want := range map[string]string{
		"отчёт":   `[{"path":"Архив/Отчёт 2026.pdf","kind":"file","size":0},{"path":"Семья/Отчёт 2026.pdf","kind":"file","size":7}]`,
		"ЬЯ/от":   `[{"path":"Семья/Отчёт 2026.pdf","kind":"file","size":7}]`,
		"EMPTY":   `[{"path":"empty","kind":"directory","size":0}]`,
		"K":       `[{"path":"K.txt","kind":"file","size":1}]`,
		"private": "[]", "other": "[]", "*.pdf": "[]", "отчет": "[]", strings.Repeat("я", 128): "[]",
	} {
		q.Set("q", term)
		got, _ := json.Marshal(checkSearch(t, s, searchRequest(q), 200).Matches)
		if string(got) != want {
			t.Fatalf("%s: %s", term, got)
		}
	}
	after, _ := json.Marshal(s.state)
	if !bytes.Equal(before, after) {
		t.Fatal("history changed")
	}
	if _, err := os.Stat(filepath.Join(s.data, "dump-b")); !os.IsNotExist(err) {
		t.Fatal("wrong point")
	}
}
func TestSnapshotSearchBoundary(t *testing.T) {
	s, q := searchFixture(t, diffTar(t, 1, "private=x"))
	for key := range q {
		r := searchRequest(q)
		r.URL.RawQuery += "&" + key + "=" + q.Get(key)
		checkSearch(t, s, r, 400)
		r = searchRequest(q)
		p := r.URL.Query()
		p.Del(key)
		r.URL.RawQuery = p.Encode()
		checkSearch(t, s, r, 400)
	}
	for _, v := range []string{"", "  ", "x\n", "a\x00", "\xff", strings.Repeat("a", 257), strings.Repeat("a", 8193)} {
		q.Set("q", v)
		checkSearch(t, s, searchRequest(q), 400)
	}
	q.Set("q", "private")
	for _, k := range []string{"Range", "If-Match", "Upgrade", "Trailer", "Expect"} {
		r := searchRequest(q)
		r.Header.Add(k, "")
		checkSearch(t, s, r, 400)
	}
	for _, grant := range []string{"background.run", "storage.shared.read", ""} {
		r := searchRequest(q)
		r.Header.Set("X-Usecloud-Permissions", grant)
		checkSearch(t, s, r, 403)
	}
	r := searchRequest(q)
	r.Header.Del("X-Usecloud-User")
	checkSearch(t, s, r, 403)
	r = searchRequest(q)
	r.ContentLength = 1
	checkSearch(t, s, r, 400)
	r = searchRequest(q)
	r.Method = "HEAD"
	checkSearch(t, s, r, 400)
	r = searchRequest(q)
	r.URL.RawQuery = strings.Replace(r.URL.RawQuery, "search=", "%73earch=", 1)
	checkSearch(t, s, r, 400)
	for _, extra := range []string{"&browse=1", "&copy=entry", "&trial=1", "&diff=1"} {
		r = searchRequest(q)
		r.URL.RawQuery += extra
		checkSearch(t, s, r, 400)
	}
	for _, raw := range []string{q.Encode(), "snapshot=a&SEARCH=1", "snapshot=a&%73earch=1", "snapshot=a&q=private", "snapshot=a&file=.&pick=."} {
		checkSearch(t, s, httptest.NewRequest("GET", "/restore?"+raw, nil), 400)
	}
	for key, v := range map[string]string{"source": "elsewhere", "revision": strings.Repeat("0", 64), "snapshot": "b", "plan": "other"} {
		p := searchRequest(q).URL.Query()
		p.Set(key, v)
		status := 409
		if key == "plan" {
			status = 400
		}
		checkSearch(t, s, searchRequest(p), status)
	}
	if _, err := os.Stat(filepath.Join(s.data, "dump-a")); !os.IsNotExist(err) {
		t.Fatal("unexpected staging")
	}
}
func TestSnapshotSearchArchive(t *testing.T) {
	for _, bad := range [][]string{{"K", "K"}, {"../outside"}, {"orphan/file=x"}, {"repeat", "repeat"}, {"unsafe%20=x"}} {
		s, q := searchFixture(t, diffTar(t, 1, append([]string{"private=x"}, bad...)...))
		checkSearch(t, s, searchRequest(q), 422)
	}
	data := diffTar(t, 1, "private=x", "outside=secret")
	s, q := searchFixture(t, data)
	if err := os.WriteFile(filepath.Join(s.data, "a"), bytes.Replace(data, []byte("secret"), []byte("edited"), 1), 0600); err != nil {
		t.Fatal(err)
	}
	checkSearch(t, s, searchRequest(q), 422)
	s, q = searchFixture(t, append(data, 1))
	checkSearch(t, s, searchRequest(q), 422)
	s, q = searchFixture(t, data)
	if err := os.WriteFile(s.engine, []byte(strings.Replace(diffFixtureScript, "size=$(wc -c < \"$HOME/$8\")", "size=1073741825", 1)), 0700); err != nil {
		t.Fatal(err)
	}
	checkSearch(t, s, searchRequest(q), 413)
	if _, err := os.Stat(filepath.Join(s.data, "dump-a")); !os.IsNotExist(err) {
		t.Fatal("oversize staged")
	}
}
func TestSnapshotSearchLimits(t *testing.T) {
	for _, c := range []struct{ count, width, status int }{{100, 0, 200}, {101, 0, 413}, {100, 220, 413}, {95, 220, 413}} {
		var entries []string
		prefix := ""
		if c.width > 0 {
			for range 3 {
				prefix += strings.Repeat("&", c.width)
				entries = append(entries, prefix)
				prefix += "/"
			}
		}
		for i := range c.count {
			entries = append(entries, fmt.Sprintf("%sprivate%d=", prefix, i))
		}
		s, q := searchFixture(t, diffTar(t, 1, entries...))
		d := checkSearch(t, s, searchRequest(q), c.status)
		if c.status == 200 && len(d.Matches) != 100 {
			t.Fatal("truncated")
		}
	}
	for _, count := range []int{65, 10001} {
		entries := make([]string, count)
		for i := range entries {
			entries[i] = fmt.Sprint(i)
			if count == 65 {
				entries[i] = strings.Repeat("d/", i) + "d"
			}
		}
		s, q := searchFixture(t, diffTar(t, 1, entries...))
		checkSearch(t, s, searchRequest(q), 413)
	}
}
func TestSnapshotSearchDuringRead(t *testing.T) {
	for _, id := range []string{"stale", "cancel"} {
		t.Run(id, func(t *testing.T) {
			data := diffTar(t, 1, "private=x")
			s, q := searchFixture(t, data)
			wait := filepath.Join(s.data, "wait-a")
			if err := os.WriteFile(wait, nil, 0600); err != nil {
				t.Fatal(err)
			}
			ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
			defer cancel()
			done := make(chan *httptest.ResponseRecorder, 1)
			go func() {
				w := httptest.NewRecorder()
				s.handler().ServeHTTP(w, searchRequest(q).WithContext(ctx))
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
			checkSearch(t, s, searchRequest(q), 409)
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
			if w.Code != want || strings.Contains(w.Body.String(), "private") || strings.Contains(w.Body.String(), "matches") {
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

func TestSnapshotSearchSelectedPlan(t *testing.T) {
	legacy, _ := searchFixture(t, diffTar(t, 1, "private-legacy=x"))
	chosen, q := searchFixture(t, diffTar(t, 1, "private-chosen=x"))
	chosen.id = strings.Repeat("A", 26)
	q.Set("plan", chosen.id)
	q.Set("revision", chosen.entryCopyPoints()[0].Revision)
	registry := &planRegistry{legacy: legacy, plans: map[string]*service{chosen.id: chosen}}
	w := httptest.NewRecorder()
	registry.handler().ServeHTTP(w, searchRequest(q))
	var d searchResult
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &d) != nil || d.Plan != chosen.id || len(d.Matches) != 1 || d.Matches[0].Path != "private-chosen" {
		t.Fatal(w.Code, w.Body.String())
	}
	if _, err := os.Stat(filepath.Join(legacy.data, "dump-a")); !os.IsNotExist(err) {
		t.Fatal("read unrelated plan")
	}
}

func TestSnapshotSearchLateAliasAfterResultLimit(t *testing.T) {
	entries := make([]string, 101)
	for i := range entries {
		entries[i] = fmt.Sprintf("private%d=x", i)
	}
	// The fixture pins the digest of the entire TAR, including both
	// nonmatching names that collide under Unicode simple folding.
	entries = append(entries, "K.txt=a", "K.txt=b")
	s, q := searchFixture(t, diffTar(t, 1, entries...))
	checkSearch(t, s, searchRequest(q), http.StatusUnprocessableEntity)
}
