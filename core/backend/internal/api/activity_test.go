package api

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"usecloudos/backend/internal/auth"
	"usecloudos/backend/internal/buildinfo"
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

type locatedActivity struct {
	fakeSystemService
	during func()
}

func (f locatedActivity) Activity(context.Context) (system.Activity, error) {
	f.during()
	return system.Activity{Devices: []system.ActivityRow{{Name: "fixture"}}, Inventory: &system.Inventory{}}, nil
}

func testLocatedActivity(t *testing.T, a auth.Auth, cookie *http.Cookie, sql func(string)) {
	t.Helper()
	for _, status := range []int{200, 403} {
		f := locatedActivity{during: func() {
			if status == 403 {
				sql("UPDATE users SET role='user' WHERE id='owner'")
			}
		}}
		h := a.Protect(New(&f, nil, buildinfo.Info{}).WithHealthAuth(a).Handler())
		req := httptest.NewRequest("GET", "http://localhost/api/v1/storage/activity", nil)
		req.AddCookie(cookie)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, req)
		if status == 403 {
			sql("UPDATE users SET role='admin' WHERE id='owner'")
		}
		if w.Code != status || w.Header().Get("Cache-Control") != "no-store" {
			t.Fatal(w.Code)
		}
		for _, field := range []string{"fixture", "inventory"} {
			if strings.Contains(w.Body.String(), field) != (status == 200) {
				t.Fatal(status, field)
			}
		}
	}
}
