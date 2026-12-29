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
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"usecloudos/backend/internal/api"
	"usecloudos/backend/internal/buildinfo"
	"usecloudos/backend/internal/diskhealth"
	"usecloudos/backend/internal/system"
)

// Inject at the inventory boundary. Linux diskseq correlation is tested by
// TestHealthIdentity. Never construct a provider that opens the host's sysfs.
type healthSource struct {
	system.Provider
	calls          atomic.Int32
	inventory      func() (system.Inventory, error)
	inventoryCalls atomic.Int32
	adjust         func(*system.Inventory)
	read           func(context.Context) (system.DeviceHealth, error)
}

func (s *healthSource) Inventory(context.Context) (system.Inventory, error) {
	s.inventoryCalls.Add(1)
	if s.inventory != nil {
		return s.inventory()
	}
	size := uint64(128 << 30)
	return system.Inventory{Devices: []system.BlockDevice{
		{Name: "sda", Kind: "disk", Transport: "USB", Mount: "read-only", Size: &size},
		{Name: "sdb", Kind: "disk", Mount: "unknown"},
	}}, nil
}

func (s *healthSource) HealthInventory(ctx context.Context, name string) (system.Inventory, error) {
	s.calls.Add(1)
	inv, _ := s.Inventory(ctx)
	if name != "sda" {
		return inv, nil
	}
	if deadline, ok := ctx.Deadline(); !ok || time.Until(deadline) > 5*time.Second {
		return inv, errors.New("missing service deadline")
	}
	h, err := s.read(ctx)
	inv.Devices[0].Health = &h
	if s.adjust != nil {
		s.adjust(&inv)
	}
	return inv, err
}

// Each step replaces the entire observation, never a name-based join.
func backingInventory(step string) (system.Inventory, error) {
	inv := system.Inventory{
		RootMountRelation: "different",
		Devices: []system.BlockDevice{
			{Name: "sda", Kind: "disk", Mount: "not-observed"},
			{Name: "sda1", Kind: "partition", Parent: "sda", Mount: "read-only", SystemMount: true},
			{Name: "sda2", Kind: "partition", Parent: "sda", Mount: "not-observed"},
			{Name: "md0", Kind: "virtual", Mount: "not-observed"},
			{Name: "dm-0", Kind: "virtual", Mount: "read-write", DataMount: true},
		},
		Backing: map[string][]string{"sda": {}, "md0": {"sda2"}, "dm-0": {"md0"}},
	}
	switch step {
	case "same", "bind":
		inv.Devices[4].DataMount = false
		inv.Devices[4].Mount = "not-observed"
		if step == "same" {
			inv.RootMountRelation = "same"
		} else {
			inv.Devices[1].DataMount = true
		}
	case "leaf":
		inv.Backing["md0"] = []string{}
	case "missing":
		inv.Backing = nil
	case "partial":
		inv.Partial = true
	case "unavailable":
		return system.Inventory{}, errors.New("private-marker")
	}
	return inv, nil
}

func TestStorageHealthContract(t *testing.T) {
	withCandidateHTTP(t, func(h HTTP, exec func(string)) {
		const devices = "/api/v1/storage/devices"
		const check = devices + "/health?device=sda"
		src := &healthSource{}
		router := h.Bind(api.New(system.NewService(src), nil, buildinfo.Info{}).WithHealthAuth(h.Auth).Handler())
		login := func(name string) *http.Cookie {
			req := httptest.NewRequest("POST", h.Auth.Origin+"/api/v1/login", strings.NewReader(`{"username":"`+name+`","password":"synthetic-test-only"}`))
			req.Header.Set("Origin", h.Auth.Origin)
			w := httptest.NewRecorder()
			router.ServeHTTP(w, req)
			if w.Code != 200 || len(w.Result().Cookies()) != 1 {
				t.Fatal("login", w.Code)
			}
			return w.Result().Cookies()[0]
		}
		get := func(ctx context.Context, cookie *http.Cookie, path string) *httptest.ResponseRecorder {
			req := httptest.NewRequestWithContext(ctx, "GET", h.Auth.Origin+path, nil)
			req.Header.Set("X-Usecloud-Role", "admin")
			if cookie != nil {
				req.AddCookie(cookie)
			}
			w := httptest.NewRecorder()
			router.ServeHTTP(w, req)
			return w
		}
		assertResponse := func(w *httptest.ResponseRecorder, code int) {
			t.Helper()
			if w.Code != code || (code != 401 && w.Header().Get("Cache-Control") != "no-store") {
				t.Fatalf("status %d want %d or invalid cache policy", w.Code, code)
			}
			for _, secret := range []string{"private-marker", "diskseq", "serial", "/dev/", "/sys/", "token_hash"} {
				if strings.Contains(w.Body.String(), secret) {
					t.Fatal("private field")
				}
			}
			if code != 200 && strings.Contains(w.Body.String(), "sda") {
				t.Fatal("device on denial")
			}
		}
		request := func(cookie *http.Cookie, path string, code int, calls int32) map[string]any {
			t.Helper()
			before := src.calls.Load()
			w := get(t.Context(), cookie, path)
			assertResponse(w, code)
			if src.calls.Load()-before != calls {
				t.Fatal("unexpected health read", path)
			}
			if code != 200 {
				return nil
			}
			var body struct {
				Devices []struct {
					Health map[string]any
					Size   uint64 `json:"size_bytes"`
					Mount  string
				}
			}
			if json.Unmarshal(w.Body.Bytes(), &body) != nil || len(body.Devices) != 2 || body.Devices[1].Health != nil || body.Devices[0].Size != 128<<30 || body.Devices[0].Mount != "read-only" {
				t.Fatal("inventory changed")
			}
			return body.Devices[0].Health
		}
		exec("INSERT INTO users(id,username,password_hash,role) SELECT 'member','member',password_hash,'user' FROM users WHERE id='owner'")
		member, admin := login("member"), login("owner")
		fresh := func() system.DeviceHealth {
			now, temp, warn := time.Now().UTC(), 37, true
			return system.DeviceHealth{Status: "passed", CurrentVerdict: "passed", ObservedAt: &now, TemperatureC: &temp, HistoryWarning: &warn}
		}
		id := system.DiskIdentity{Name: "sda", Number: "8:0", Sequence: 17}
		partial := func(ctx context.Context, mode string) (system.DeviceHealth, error) {
			start := time.Now()
			source := system.HealthSource(func(context.Context, system.DiskIdentity) (system.HealthCapture, error) {
				return system.HealthCapture{Identity: id, ObservedAt: time.Now(),
					Raw:     []byte(`{"json_format_version":[1,0],"smartctl":{"version":[7,4],"exit_status":12},"device":{"type":"ata","protocol":"ATA"},"smart_status":{"passed":false}}`),
					Outcome: diskhealth.Outcome{Exited: true, ExitCode: 12}}, nil
			})
			obs, err := source.ReadHealth(ctx, id)
			if err != nil {
				return system.DeviceHealth{}, err
			}
			current := id
			if mode == "replaced" {
				current.Sequence++
			}
			projected := obs.Project(current, start, time.Now())
			if mode == "stale" {
				old := start.Add(-time.Minute)
				projected.ObservedAt = &old
			}
			return projected, nil
		}

		// The optional Playwright child protocol accepts only the two selected GETs.
		// Auth cookies, credentials and SQL stay in this process.
		if mode := os.Getenv("USECLOUD_HEALTH_PIPE"); mode == "401" || mode == "403" {
			in := bufio.NewScanner(os.Stdin)
			out := json.NewEncoder(os.Stdout)
			fmt.Println("protected storage ready")
			steps := []string{"inventory", "unavailable", "passed", "partial", "failed", "stale", "replaced", "timeout", "malformed", "denied", "session"}
			backing := os.Getenv("USECLOUD_BACKING_PIPE") == "1"
			if backing {
				steps = []string{"shared", "same", "bind", "leaf", "missing", "partial", "shared", "unavailable", "shared", "session"}
			}
			for _, step := range steps {
				path, code := check, 200
				if backing {
					path = devices
					src.inventory = func() (system.Inventory, error) { return backingInventory(step) }
					if step == "unavailable" {
						code = 503
					}
				} else if step == "inventory" {
					path = devices
				}
				if !in.Scan() || in.Text() != path {
					t.Fatal("unexpected browser selection", step)
				}
				src.read = func(ctx context.Context) (system.DeviceHealth, error) {
					switch step {
					case "passed":
						return fresh(), nil
					case "partial", "stale", "replaced":
						return partial(ctx, step)
					case "failed":
						v := fresh()
						zero, no := 0, false
						v.Status, v.CurrentVerdict, v.TemperatureC, v.HistoryWarning = "failed", "failed", &zero, &no
						return v, nil
					case "malformed":
						return system.DeviceHealth{Status: "private-marker"}, nil
					default:
						return system.DeviceHealth{Status: step}, nil
					}
				}
				if step == "session" {
					if mode == "401" {
						exec("UPDATE sessions SET revoked_at=now()")
						code = 401
					} else {
						exec("UPDATE users SET role='user' WHERE id='owner'")
						code = 403
					}
				}
				before := src.calls.Load()
				inventoryBefore := src.inventoryCalls.Load()
				w := get(t.Context(), admin, path)
				if backing {
					wantInventory := int32(1)
					if code == 401 || code == 403 {
						wantInventory = 0
					}
					if src.inventoryCalls.Load()-inventoryBefore != wantInventory {
						t.Fatal("unexpected inventory reads", step)
					}
				}
				assertResponse(w, code)
				wantCalls := int32(1)
				if path == devices || code != 200 {
					wantCalls = 0
				}
				if src.calls.Load()-before != wantCalls {
					t.Fatal("unexpected reads", step)
				}
				if err := out.Encode(map[string]any{"status": code, "headers": map[string]string{"cache-control": w.Header().Get("Cache-Control"), "content-type": w.Header().Get("Content-Type")}, "body": w.Body.String()}); err != nil {
					t.Fatal(err)
				}
			}
			return
		}
		// A provider with ordinary inventory only must not acquire health access.
		normal := router
		basic := struct {
			system.Provider
			system.InventoryReader
		}{InventoryReader: src}
		router = h.Bind(api.New(system.NewService(basic), nil, buildinfo.Info{}).WithHealthAuth(h.Auth).Handler())
		request(admin, check, 503, 0)
		if request(admin, devices, 200, 0) != nil {
			t.Fatal("health without provider")
		}
		router = normal
		request(nil, check, 401, 0)
		request(member, check, 403, 0)
		request(admin, check+"&device=sdb", 400, 0)
		request(admin, devices+"/health?device=missing", 404, 1)
		if request(admin, devices, 200, 0) != nil {
			t.Fatal("implicit observation")
		}
		for _, status := range []string{"unavailable", "passed", "unknown", "failed", "standby", "unsupported", "timeout", "partial", "denied", "stale"} {
			src.read = func(context.Context) (system.DeviceHealth, error) {
				v := fresh()
				switch status {
				case "partial":
					v.Status, v.CurrentVerdict = "partial", ""
				case "failed":
					v.Status, v.CurrentVerdict, v.HistoryWarning, v.TemperatureC = "failed", "failed", nil, nil
				case "standby":
					v.Status, v.CurrentVerdict = "standby", ""
				case "stale":
					old := time.Now().Add(-time.Minute)
					v.ObservedAt = &old
				case "unknown":
					v.CurrentVerdict = "private-marker"
				default:
					v.Status = status
				}
				return v, nil
			}
			got := request(admin, check, 200, 1)
			if got["status"] != status {
				t.Fatal("wrong health", status)
			}
			switch status {
			case "passed", "failed", "standby":
				at, _ := got["observed_at"].(string)
				if _, err := time.Parse(time.RFC3339Nano, at); err != nil || !strings.HasSuffix(at, "Z") {
					t.Fatal("timestamp")
				}
				delete(got, "observed_at")
				if status != "standby" {
					if got["current_verdict"] != status {
						t.Fatal("current verdict")
					}
					delete(got, "current_verdict")
				}
				if status == "passed" {
					if got["history_warning"] != true || got["temperature_c"] != float64(37) {
						t.Fatal("history or temperature")
					}
					delete(got, "history_warning")
					delete(got, "temperature_c")
				}
			}
			if len(got) != 1 {
				t.Fatal("inherited or unexpected measurements", status)
			}
		}
		// Incomplete device evidence and an incomplete inventory are distinct.
		for _, tc := range []struct{ mode, want string }{
			{"verified", "partial"}, {"incomplete inventory", "partial"}, {"stale", "stale"}, {"replaced", "unknown"},
			{"unconfirmed failure", "partial"}, {"partial pass", "partial"}, {"incomplete pass", "partial"},
		} {
			src.adjust = func(inv *system.Inventory) {
				inv.Partial = tc.mode == "incomplete inventory" || tc.mode == "incomplete pass"
			}
			src.read = func(ctx context.Context) (system.DeviceHealth, error) {
				v := fresh()
				switch tc.mode {
				case "unconfirmed failure":
					v.Status, v.CurrentVerdict = "partial", "failed"
					return v, nil
				case "partial pass":
					v.Status = "partial"
					return v, nil
				case "incomplete pass":
					return v, nil
				}
				return partial(ctx, tc.mode)
			}
			got := request(admin, check, 200, 1)
			if got["status"] != tc.want {
				t.Fatal("wrong status", tc.mode, got["status"])
			}
			if tc.mode == "verified" {
				at, _ := got["observed_at"].(string)
				if _, err := time.Parse(time.RFC3339Nano, at); err != nil || !strings.HasSuffix(at, "Z") || got["current_verdict"] != "failed" || len(got) != 3 {
					t.Fatal("partial failure projection")
				}
			} else if len(got) != 1 {
				t.Fatal("unsafe partial projection", tc.mode)
			}
		}
		src.adjust = nil
		src.read = func(context.Context) (system.DeviceHealth, error) {
			v := fresh()
			no := false
			v.HistoryWarning = &no
			return v, nil
		}
		if got := request(admin, check, 200, 1); got["current_verdict"] != "passed" || len(got) != 4 || got["temperature_c"] != float64(37) || got["observed_at"] == nil || got["status"] != "passed" {
			t.Fatal("false history must be omitted")
		}
		for _, temp := range []int{-129, -128, 0, 254, 255} {
			src.read = func(context.Context) (system.DeviceHealth, error) {
				v := fresh()
				v.TemperatureC = &temp
				return v, nil
			}
			got := request(admin, check, 200, 1)
			value, present := got["temperature_c"]
			if got["current_verdict"] != "passed" || present != (temp >= -128 && temp <= 254) || (present && value != float64(temp)) {
				t.Fatal("temperature projection", temp)
			}
		}
		src.read = func(context.Context) (system.DeviceHealth, error) { return fresh(), nil }
		for _, adjust := range []func(*system.Inventory){
			func(inv *system.Inventory) { inv.Devices[1].Name = "sda" },
			func(inv *system.Inventory) { inv.Devices[1].Name = "../private-marker" },
			func(inv *system.Inventory) {
				for n := len(inv.Devices); n < 129; n++ {
					inv.Devices = append(inv.Devices, system.BlockDevice{Name: fmt.Sprintf("disk%d", n), Kind: "disk", Mount: "unknown"})
				}
			},
		} {
			src.adjust = adjust
			request(admin, check, 503, 1)
		}
		src.adjust = nil
		src.read = func(context.Context) (system.DeviceHealth, error) { return fresh(), errors.New("private-marker") }
		request(admin, check, 503, 1)
		for _, change := range []string{"role", "expiry", "revoke", "cancel"} {
			ctx, cancel := context.WithCancel(t.Context())
			defer cancel()
			started, release := make(chan struct{}), make(chan struct{})
			src.read = func(c context.Context) (system.DeviceHealth, error) {
				close(started)
				select {
				case <-release:
				case <-c.Done():
				}
				return fresh(), nil
			}
			done := make(chan *httptest.ResponseRecorder, 1)
			go func() { done <- get(ctx, admin, check) }()
			select {
			case <-started:
			case <-time.After(6 * time.Second):
				t.Fatal("no observation", change)
			}
			switch change {
			case "role":
				exec("UPDATE users SET role='user' WHERE id='owner'")
			case "expiry":
				exec("UPDATE sessions SET expires_at=now()-interval '1 minute'")
			case "revoke":
				exec("UPDATE sessions SET revoked_at=now()")
			case "cancel":
				cancel()
			}
			close(release)
			assertResponse(<-done, 403)
			if change == "role" {
				exec("UPDATE users SET role='admin' WHERE id='owner'")
			}
			if change == "expiry" || change == "revoke" {
				request(admin, check, 401, 0)
				admin = login("owner")
			}
		}
	})
}
