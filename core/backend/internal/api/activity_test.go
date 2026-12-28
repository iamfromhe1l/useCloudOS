package api

import (
	"context"
	"net/http/httptest"
	"testing"
	"usecloudos/backend/internal/auth"
	"usecloudos/backend/internal/system"
)

type activityFake struct {
	fakeSystemService
	calls int
}

func (f *activityFake) Activity(context.Context) (system.Activity, error) {
	f.calls++
	return system.Activity{Devices: []system.ActivityRow{}}, f.err
}
func TestActivityGate(t *testing.T) {
	f := &activityFake{}
	h := newTestHandler(f)
	for _, tc := range []struct {
		method        string
		protect, dev  bool
		status, calls int
	}{
		{"GET", false, false, 403, 0}, {"GET", true, false, 401, 0}, {"POST", true, true, 405, 0}, {"GET", true, true, 200, 1},
	} {
		handler := h
		if tc.protect {
			handler = auth.Auth{Development: tc.dev}.Protect(h)
		}
		req := httptest.NewRequest(tc.method, "http://localhost/api/v1/storage/activity", nil)
		req.RemoteAddr = "127.0.0.1:1234"
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, req)
		if w.Code != tc.status || f.calls != tc.calls || tc.status == 200 && w.Header().Get("Cache-Control") != "no-store" {
			t.Fatal(w.Code, f.calls)
		}
	}
}
