//go:build linux

package family

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

type observedUpload struct {
	io.ReadCloser
	started chan struct{}
}

func (b *observedUpload) Read(p []byte) (int, error) {
	select {
	case <-b.started:
	default:
		close(b.started)
	}
	return b.ReadCloser.Read(p)
}

func TestDeniedUploadUnix(t *testing.T) {
	handler, _, _ := familyHandlerFixture(t)
	owner := func(method, path, body string, status int) string {
		t.Helper()
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req.WithContext(context.WithValue(req.Context(), fixtureIdentityKey{}, "alex")))
		if rec.Code != status {
			t.Fatalf("%s: got %d want %d", method, rec.Code, status)
		}
		return rec.Body.String()
	}
	var folder FolderView
	if err := json.Unmarshal([]byte(owner("POST", "/family/folders", `{"name":"Notes"}`, 201)), &folder); err != nil {
		t.Fatal(err)
	}
	grants := "/family/grants?folder=" + folder.ID
	target := "/family/content?folder=" + folder.ID + "&path=new.txt"
	owner("PUT", grants, `{"member":"sam","access":"view"}`, 204)
	for _, mode := range []string{"split", "stalled", "truncated", "edit"} {
		t.Run(mode, func(t *testing.T) {
			if mode == "edit" {
				owner("PUT", grants, `{"member":"sam","access":"edit"}`, 204)
			}
			socket := filepath.Join(t.TempDir(), "f")
			listener, err := net.Listen("unix", socket)
			if err != nil {
				t.Fatal(err)
			}
			// Send the body only once the handler starts reading. A premature 403
			// would close the Unix stream while the gateway is still writing.
			started := make(chan struct{})
			done := make(chan struct{}, 1)
			server := &http.Server{Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {

				r.Body = &observedUpload{r.Body, started}
				handler.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), fixtureIdentityKey{}, "sam")))
				done <- struct{}{}
			})}
			go server.Serve(listener)
			defer server.Close()
			conn, err := net.DialTimeout("unix", socket, time.Second)
			if err != nil {
				t.Fatal(err)
			}
			defer conn.Close()
			if err := conn.SetDeadline(time.Now().Add(2 * time.Second)); err != nil {
				t.Fatal(err)
			}
			if _, err := fmt.Fprintf(conn, "PUT %s HTTP/1.1\r\nHost: application\r\nConnection: close\r\nContent-Length: 3\r\n\r\n", target); err != nil {
				t.Fatal(err)
			}
			select {
			case <-started:
			case <-done:
				t.Fatal("handler returned before the body write")
			case <-time.After(time.Second):
				t.Fatal("read not started")
			}
			if mode != "stalled" {
				body := "new"
				if mode == "truncated" {
					body = "n"
				}
				if _, err := io.WriteString(conn, body); err != nil {
					t.Fatal(err)
				}
				if mode == "truncated" {
					if err := conn.(*net.UnixConn).CloseWrite(); err != nil {
						t.Fatal(err)
					}
				}
			}
			response, err := http.ReadResponse(bufio.NewReader(conn), nil)
			if err != nil {
				t.Fatal(err)
			}
			defer response.Body.Close()
			if mode == "edit" {
				if response.StatusCode != 204 || owner("GET", target, "", 200) != "new" {
					t.Fatal("edit upload failed")
				}
			} else {
				if response.StatusCode != 403 {
					t.Fatalf("denial returned %d", response.StatusCode)
				}
				owner("GET", target, "", 404)
			}
		})
	}
}

type deadlineRecorder struct {
	*httptest.ResponseRecorder
	deadlines []time.Time
	reject    bool
}

func (w *deadlineRecorder) SetReadDeadline(at time.Time) error {
	w.deadlines = append(w.deadlines, at)
	if w.reject {
		return http.ErrNotSupported
	}
	return nil
}

func TestDiscardDeniedUpload(t *testing.T) {
	for _, tc := range []struct {
		name string
		size int64
		want int
	}{
		{"small", 3, 3}, {"maximum", 4096, 4096}, {"large", 4097, 0}, {"unknown", -1, 0}, {"empty", 0, 0},
		{"expect", 3, 0}, {"keepalive", 3, 0}, {"cancelled", 3, 0}, {"unsupported", 3, 0}, {"short deadline", 3, 3},
	} {
		t.Run(tc.name, func(t *testing.T) {
			body := strings.NewReader(strings.Repeat("x", 4097))
			r := httptest.NewRequest("PUT", "/family/content", body)
			r.Close = tc.name != "keepalive"
			r.ContentLength = tc.size
			if tc.name == "expect" {
				r.Header.Set("Expect", "100-continue")
			}
			if tc.name == "cancelled" {
				ctx, cancel := context.WithCancel(r.Context())
				cancel()
				r = r.WithContext(ctx)
			}
			before := time.Now()
			limit := before.Add(250 * time.Millisecond)
			if tc.name == "short deadline" {
				limit = before.Add(150 * time.Millisecond)
				ctx, cancel := context.WithDeadline(r.Context(), limit)
				defer cancel()
				r = r.WithContext(ctx)
			}
			w := &deadlineRecorder{ResponseRecorder: httptest.NewRecorder(), reject: tc.name == "unsupported"}
			discardDeniedUpload(w, r)
			if read := 4097 - body.Len(); read != tc.want {
				t.Fatalf("read %d want %d", read, tc.want)
			}
			if tc.want > 0 {
				if tc.name != "short deadline" {
					limit = time.Now().Add(250 * time.Millisecond)
				}
				if len(w.deadlines) != 2 || !w.deadlines[0].After(before) || w.deadlines[0].After(limit) || !w.deadlines[1].IsZero() {
					t.Fatalf("deadlines: %v", w.deadlines)
				}
			} else if !w.reject && len(w.deadlines) != 0 {
				t.Fatal("unexpected deadline")
			}
		})
	}
}

type cancelOnRead struct {
	io.ReadCloser
	cancel context.CancelFunc
}

func (b cancelOnRead) Read(p []byte) (int, error) {
	b.cancel()
	return b.ReadCloser.Read(p[:1])
}

func TestDiscardStopsOnCancellation(t *testing.T) {
	body := strings.NewReader("new")
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	r := httptest.NewRequestWithContext(ctx, "PUT", "/family/content", body)
	r.Close = true
	r.Body = cancelOnRead{r.Body, cancel}
	w := &deadlineRecorder{ResponseRecorder: httptest.NewRecorder()}
	discardDeniedUpload(w, r)
	if body.Len() != 2 || len(w.deadlines) != 2 || !w.deadlines[1].IsZero() {
		t.Fatal("continued reading after cancellation or left deadline set")
	}
}
