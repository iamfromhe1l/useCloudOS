//go:build linux

package platform

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"reflect"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"usecloudos/backend/internal/api"
	"usecloudos/backend/internal/buildinfo"
	"usecloudos/backend/internal/system"
	"usecloudos/backend/internal/upshealth"
)

// The same sequence runs in Core CI without Chromium. In pipe mode each
// observation must first be requested by the built Settings UI.
func TestPowerContract(t *testing.T) {
	withCandidateHTTP(t, func(h HTTP, exec func(string)) {
		const path = "/api/v1/system/ups"
		mode := os.Getenv("USECLOUD_POWER_PIPE")
		if mode != "" && mode != "401" && mode != "403" {
			t.Fatal("invalid pipe mode")
		}
		in, out := bufio.NewScanner(os.Stdin), json.NewEncoder(os.Stdout)
		var reader system.UPSReader
		router := h.Bind(api.New(nil, nil, buildinfo.Info{}).WithHealthAuth(h.Auth).WithUPS(&reader).Handler())
		var calls atomic.Int32
		var cookie *http.Cookie
		request := func(method, target, body string, code int, reads int32) *httptest.ResponseRecorder {
			t.Helper()
			req := httptest.NewRequestWithContext(t.Context(), method, h.Auth.Origin+target, strings.NewReader(body))
			req.Header.Set("Origin", h.Auth.Origin)
			req.Header.Set("X-Usecloud-Role", "admin")
			if cookie != nil {
				req.AddCookie(cookie)
			}
			w := httptest.NewRecorder()
			before := calls.Load()
			router.ServeHTTP(w, req)
			if w.Code != code || calls.Load()-before != reads || len(w.Result().Cookies()) != 0 || (code != 401 && w.Header().Get("Cache-Control") != "no-store") {
				t.Fatal("unexpected authorization, headers or read count", w.Code, code)
			}
			if strings.Contains(w.Body.String(), "private-marker") || (code != 200 && strings.Contains(w.Body.String(), "observedAt")) {
				t.Fatal("unexpected disclosure")
			}
			return w
		}
		request("GET", path, "", 401, 0)
		login := httptest.NewRequest("POST", h.Auth.Origin+"/api/v1/login", strings.NewReader(`{"username":"owner","password":"synthetic-test-only"}`))
		login.Header.Set("Origin", h.Auth.Origin)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, login)
		if rec.Code != 200 || len(rec.Result().Cookies()) != 1 {
			t.Fatal("admin login")
		}
		cookie = rec.Result().Cookies()[0]
		generation := new(system.UPSGeneration)
		reader.Bind(generation, func(context.Context) (system.UPSSample, error) {
			calls.Add(1)
			return system.UPSSample{}, errors.New("private-marker")
		})
		request("POST", path, "", 405, 0)
		request("GET", path+"?device=private-marker", "", 400, 0)
		request("GET", path, "private-marker", 400, 0)
		if mode != "" {
			fmt.Println("protected power ready")
		}
		// Raw input and the exact expected flags are independent of the parser.
		for _, tc := range []struct{ name, listing, status, expected string }{
			{"absent", "", "unavailable", ""},
			{"mains", "CHRG OL\nbattery.charge: 82.5\nbattery.runtime: 2678400", "observed", "OL CHRG"},
			{"battery", "OB DISCHRG", "observed", "OB DISCHRG"},
			{"low", "OB LB\nbattery.charge: 0\nbattery.runtime: 0", "observed", "OB LB"},
			{"replace", "OL RB", "observed", "OL RB"},
			{"output", "OL BYPASS OFF DISCHRG", "observed", "OL OFF BYPASS DISCHRG"},
			{"warnings", "ALARM OVER FSD\nbattery.charge: 88", "unknown", "FSD ALARM OVER"},
			{"waiting", "WAIT", "unknown", ""},
			{"conflict", "OL OB", "unknown", ""},
			{"independent", "OL LB HB RB\nbattery.runtime: 90", "unknown", "RB"},
			{"invalid-time", "OL\nbattery.runtime: 2678401", "unknown", ""},
			{"malformed", "OL private-marker", "unknown", ""},
			{"partial", "OL RB", "unknown", ""},
			{"stale", "OL ALARM", "stale", ""},
			{"timeout", "OB LB", "timeout", ""},
			{"unsupported", "OL", "unsupported", ""},
			{"error", "OL", "error", ""},
			{"foreign", "OL RB", "unavailable", ""},
			{"rebound", "OL RB", "unavailable", ""},
			{"recovery", "OL", "observed", "OL"},
			{"session", "OL", "denied", ""},
		} {
			step := tc.name
			if mode != "" && (!in.Scan() || in.Text() != path) {
				t.Fatal("missing explicit power request", step)
			}
			code, reads := 200, int32(1)
			gen := new(system.UPSGeneration)
			reader.BindCapture(gen, func(context.Context) (system.UPSCapture, error) {
				calls.Add(1)
				sample := system.UPSCapture{Generation: gen, Outcome: upshealth.Success, ObservedAt: time.Now().UTC(),
					Stdout: []byte("ups.status: " + tc.listing + "\ndevice.serial: private-marker\n")}
				switch step {
				case "partial":
					sample.Outcome = upshealth.Partial
				case "stale":
					sample.ObservedAt = sample.ObservedAt.Add(-time.Hour)
				case "timeout":
					sample.Outcome = upshealth.Timeout
				case "unsupported":
					sample.Outcome = upshealth.Unsupported
				case "error":
					return sample, errors.New("private-marker")
				case "foreign":
					sample.Generation = new(system.UPSGeneration)
				case "rebound":
					reader.BindCapture(nil, nil)
				}
				return sample, nil
			})
			switch step {
			case "absent":
				reader.BindCapture(nil, nil)
				reads = 0
			case "session":
				reads = 0
				if mode == "401" {
					exec("UPDATE sessions SET revoked_at=now()")
					code = 401
				} else {
					exec("UPDATE users SET role='user' WHERE id='owner'")
					code = 403
				}
			}
			w := request("GET", path, "", code, reads)
			var got map[string]any
			if json.Unmarshal(w.Body.Bytes(), &got) != nil {
				t.Fatal("invalid JSON", step)
			}
			if code == 200 {
				want := map[string]any{"status": tc.status}
				if tc.expected != "" {
					raw, _ := got["observedAt"].(string)
					stamp, err := time.Parse(time.RFC3339Nano, raw)
					if err != nil || !strings.HasSuffix(raw, "Z") || stamp.After(time.Now()) {
						t.Fatal("invalid observation date", step)
					}
					want["observedAt"] = raw
					var list []any
					for _, f := range strings.Fields(tc.expected) {
						list = append(list, f)
					}
					want["flags"] = list
					switch step {
					case "mains":
						want["chargePercent"] = 82.5
						want["runtimeSeconds"] = float64(2678400)
					case "low":
						want["chargePercent"] = float64(0)
						want["runtimeSeconds"] = float64(0)
					}
				}
				if !reflect.DeepEqual(got, want) {
					t.Fatal("wrong power evidence", step)
				}
			} else {
				for _, field := range []string{"flags", "observedAt", "chargePercent", "runtimeSeconds"} {
					if _, ok := got[field]; ok {
						t.Fatal("measurement after denial")
					}
				}
			}
			if mode != "" {
				headers := map[string]string{"cache-control": w.Header().Get("Cache-Control"), "content-type": w.Header().Get("Content-Type")}
				if err := out.Encode(map[string]any{"status": code, "headers": headers, "body": w.Body.String()}); err != nil {
					t.Fatal("power response pipe")
				}
			}
		}
		var clean bool
		if err := h.Database.Pool.QueryRow(t.Context(), `SELECT NOT EXISTS(SELECT FROM jobs) AND NOT EXISTS(SELECT FROM app_permissions) AND NOT EXISTS(SELECT FROM installed_apps)`).Scan(&clean); err != nil || !clean {
			t.Fatal("unexpected power side effects")
		}
	})
}
