package platform

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

type deadlineWriter struct {
	http.ResponseWriter
	deadline time.Time
	set      int
}

func (w *deadlineWriter) SetWriteDeadline(t time.Time) error {
	w.deadline = t
	w.set++
	return nil
}

type unwrappingWriter struct {
	http.ResponseWriter
	inner http.ResponseWriter
}

func (w unwrappingWriter) Unwrap() http.ResponseWriter { return w.inner }

func TestSetAppRestartResponseDeadline(t *testing.T) {
	now := time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC)
	cases := []struct {
		name    string
		action  string
		setWant int
		want    time.Time
	}{
		{"restart sets exact deadline", "restart", 1, now.Add(45 * time.Second)},
		{"start is no-op", "start", 0, time.Time{}},
		{"stop is no-op", "stop", 0, time.Time{}},
		{"unknown is no-op", "pause", 0, time.Time{}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			w := &deadlineWriter{ResponseWriter: httptest.NewRecorder()}
			setAppRestartResponseDeadline(w, tc.action, now)
			if w.set != tc.setWant {
				t.Fatalf("SetWriteDeadline calls = %d, want %d", w.set, tc.setWant)
			}
			if tc.setWant == 1 && w.deadline != tc.want {
				t.Fatalf("deadline = %v, want %v", w.deadline, tc.want)
			}
			if w.deadline.IsZero() && tc.setWant == 1 {
				t.Fatal("deadline must never be zero/unbounded")
			}
		})
	}
}

func TestSetAppRestartResponseDeadlineTraversesUnwrap(t *testing.T) {
	now := time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC)
	inner := &deadlineWriter{ResponseWriter: httptest.NewRecorder()}
	wrapped := unwrappingWriter{ResponseWriter: httptest.NewRecorder(), inner: inner}
	setAppRestartResponseDeadline(wrapped, "restart", now)
	if inner.set != 1 {
		t.Fatalf("SetWriteDeadline calls = %d, want 1", inner.set)
	}
	if inner.deadline != now.Add(45*time.Second) {
		t.Fatalf("deadline = %v, want %v", inner.deadline, now.Add(45*time.Second))
	}
}

func TestSetAppRestartResponseDeadlineUnsupportedWriter(t *testing.T) {
	// A writer with no deadline support must not panic or fail.
	setAppRestartResponseDeadline(httptest.NewRecorder(), "restart", time.Now())
}
