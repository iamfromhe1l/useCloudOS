package api

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"usecloudos/backend/internal/auth"
	"usecloudos/backend/internal/buildinfo"
	"usecloudos/backend/internal/diskhealth"
	"usecloudos/backend/internal/system"
)

// Substitute only the inventory device and capture, keeping the actual
// service slot, parser, response projection and protected HTTP handler.
type captureProvider struct {
	system.Provider
	source             system.HealthSource
	partial, truncated bool
}

func (p captureProvider) HealthInventory(ctx context.Context, name string) (system.Inventory, error) {
	id := system.DiskIdentity{Name: name, Number: "8:0", Sequence: 98765}
	start := time.Now()
	o, err := p.source.ReadHealth(ctx, id)
	if err != nil {
		return system.Inventory{}, err
	}
	h := o.Project(id, start, time.Now())
	return system.Inventory{Partial: p.partial, Truncated: p.truncated, Devices: []system.BlockDevice{{Name: name, Kind: "disk", Health: &h}}}, nil
}

func testHealthCaptures(t *testing.T, a auth.Auth, cookie *http.Cookie) {
	for _, tc := range []struct {
		name          string
		code          int
		want, verdict string
	}{
		{"complete", 32, "passed", "passed"}, {"failure", 8, "failed", "failed"},
		{"incomplete failure", 44, "partial", "failed"}, {"incomplete pass", 4, "partial", ""},
		{"missing evidence", 0, "partial", ""}, {"partial inventory", 12, "partial", ""}, {"truncated inventory", 12, "partial", ""},
		{"truncated capture", 12, "unknown", ""}, {"wrong identity", 12, "unknown", ""}, {"stale", 12, "stale", ""},
		{"malformed", 0, "unknown", ""}, {"oversize", 0, "unknown", ""}, {"process", 0, "unavailable", ""},
		{"standby", 2, "standby", ""}, {"exit alone", 2, "unavailable", ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			p := captureProvider{partial: tc.name == "partial inventory", truncated: tc.name == "truncated inventory"}
			var captured time.Time
			p.source = func(ctx context.Context, id system.DiskIdentity) (system.HealthCapture, error) {
				raw := fmt.Sprintf(`{"json_format_version":[1,0],"smartctl":{"version":[7,4],"exit_status":%d},"device":{"type":"ata","protocol":"ATA"},"serial_number":"private","smart_status":{"passed":%t},"temperature":{"current":0}}`, tc.code, tc.code&8 == 0)
				c := system.HealthCapture{Identity: id, ObservedAt: time.Now(), Raw: []byte(raw), Outcome: diskhealth.Outcome{Exited: true, ExitCode: tc.code}}
				switch tc.name {
				case "missing evidence":
					c.Raw = []byte(strings.Replace(raw, `"smart_status":{"passed":true},`, "", 1))
				case "truncated capture":
					c.Truncated = true
				case "wrong identity":
					c.Identity.Sequence++
				case "stale":
					c.ObservedAt = c.ObservedAt.Add(-time.Minute)
				case "malformed":
					c.Raw = []byte("{")
				case "oversize":
					c.Raw = []byte(raw + strings.Repeat(" ", diskhealth.MaxBytes))
				case "process":
					c.Outcome.Exited = false
				case "standby", "exit alone":
					c.Raw = nil
					c.Outcome.StandbyConfirmed = tc.name == "standby"
				}
				captured = c.ObservedAt
				return c, nil
			}
			h := a.Protect(New(system.NewService(p), nil, buildinfo.Info{}).WithHealthAuth(a).Handler())
			r := httptest.NewRequest("GET", "http://localhost/api/v1/storage/devices/health?device=sda", nil)
			r.AddCookie(cookie)
			w := httptest.NewRecorder()
			h.ServeHTTP(w, r)
			var inv system.Inventory
			if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &inv) != nil || len(inv.Devices) != 1 {
				t.Fatal(w.Code, w.Body.String())
			}
			v := inv.Devices[0].Health
			if v == nil || v.Status != tc.want || v.CurrentVerdict != tc.verdict || (v.ObservedAt != nil) != (tc.verdict != "" || tc.want == "standby") {
				t.Fatal(w.Body.String())
			}
			if !safeHealthCapture(w.Body.String(), v.ObservedAt, captured) {
				t.Fatal("invalid observed_at or leaked marker")
			}
			if (v.HistoryWarning != nil) != (tc.name == "complete") || v.HistoryWarning != nil && !*v.HistoryWarning || (v.TemperatureC != nil) != (tc.name == "complete" || tc.name == "failure") || v.TemperatureC != nil && *v.TemperatureC != 0 {
				t.Fatal(w.Body.String())
			}
		})
	}
}

// Check the exact capture instant separately. A valid UTC timestamp can
// contain the device number or sequence. Scan every other response byte.
func safeHealthCapture(body string, observed *time.Time, captured time.Time) bool {
	key := `"observed_at":`
	if observed != nil {
		field := key + `"` + captured.UTC().Format(time.RFC3339Nano) + `"`
		if !observed.Equal(captured) || strings.Count(body, key) != 1 || !strings.Contains(body, field) {
			return false
		}
		body = strings.Replace(body, field, key, 1)
	} else if strings.Contains(body, key) {
		return false
	}
	for _, marker := range []string{"private", "98765", "8:0", "serial_number", "smartctl"} {
		if strings.Contains(body, marker) {
			return false
		}
	}
	return true
}

func TestHealthCaptureMarkers(t *testing.T) {
	for _, stamp := range []string{"2026-02-01T03:48:05.123Z", "2026-02-01T03:48:15.987654Z"} {
		at, err := time.Parse(time.RFC3339Nano, stamp)
		if err != nil {
			t.Fatal(err)
		}
		body := `{"devices":[{"health":{"observed_at":"` + stamp + `"}}]}`
		if !safeHealthCapture(body, &at, at) || safeHealthCapture(body, &at, at.Add(time.Second)) {
			t.Fatal("capture time mismatch", stamp)
		}
		for _, marker := range []string{"8:0", "98765", "private", "serial_number", "smartctl", stamp} {
			leak := strings.Replace(body, `"health":`, `"extra":"`+marker+`","health":`, 1)
			if safeHealthCapture(leak, &at, at) {
				t.Fatal("missed marker", marker)
			}
		}
	}
}
