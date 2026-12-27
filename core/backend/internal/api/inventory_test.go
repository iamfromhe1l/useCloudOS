package api

import (
	"context"
	"errors"
	"net/http/httptest"
	"strings"
	"testing"
	"usecloudos/backend/internal/auth"
	"usecloudos/backend/internal/system"
)

type inventoryFake struct {
	fakeSystemService
	calls int
}

func (f *inventoryFake) Inventory(context.Context) (system.Inventory, error) {
	f.calls++
	return system.Inventory{Devices: []system.BlockDevice{{Name: "sda", Kind: "disk", Mount: "unknown"}}, Partial: true}, f.err
}
func TestStorageInventoryGate(t *testing.T) {
	f := &inventoryFake{}
	h := newTestHandler(f)
	for _, tc := range []struct {
		method             string
		protect, dev, fail bool
		status, calls      int
	}{
		{"GET", false, false, false, 403, 0}, {"GET", true, false, false, 401, 0}, {"POST", true, true, false, 405, 0}, {"GET", true, true, false, 200, 1}, {"GET", true, true, true, 503, 2},
	} {
		handler := h
		if tc.protect {
			handler = auth.Auth{Development: tc.dev}.Protect(h)
		}
		req := httptest.NewRequest(tc.method, "http://localhost/api/v1/storage/devices", nil)
		req.RemoteAddr = "127.0.0.1:1234"
		req.Header.Set("X-Usecloud-Role", "admin")
		if tc.fail {
			f.err = errors.New("private detail")
		}
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, req)
		if w.Code != tc.status || f.calls != tc.calls || strings.Contains(w.Body.String(), "private detail") {
			t.Fatal(w.Code, w.Body.String(), f.calls)
		}
		if tc.status == 200 && (!strings.Contains(w.Body.String(), `"name":"sda"`) || w.Header().Get("Cache-Control") != "no-store") {
			t.Fatal(w.Body.String())
		}
	}
}
