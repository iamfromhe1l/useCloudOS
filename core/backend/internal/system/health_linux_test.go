package system

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"time"

	"usecloudos/backend/internal/diskhealth"
)

type syntheticHealth func(context.Context, DiskIdentity) (HealthObservation, error)

func (f syntheticHealth) ReadHealth(ctx context.Context, id DiskIdentity) (HealthObservation, error) {
	return f(ctx, id)
}

func TestHealthIdentity(t *testing.T) {
	for _, tc := range []struct {
		mode, want string
		calls      int
	}{
		{"passed", "passed", 1}, {"failed", "failed", 1}, {"reuse", "unknown", 1}, {"renumber", "unknown", 1}, {"mismatch", "unknown", 1}, {"missing", "unknown", 0}, {"partial", "partial", 0}, {"stale", "stale", 1}, {"future", "unknown", 1}, {"timeout", "timeout", 1}, {"denied", "denied", 1}, {"unsupported", "unsupported", 1}, {"none", "unavailable", 0}, {"malformed", "unknown", 1}, {"legacy", "", 0}, {"partition", "", 0}, {"virtual", "", 0},
	} {
		t.Run(tc.mode, func(t *testing.T) {
			r := fixtureSys(t)
			const disk = "devices/block/sda"
			fixtureDisk(t, r, disk, "8:0", "8", false)
			fixtureDisk(t, r, disk+"/sda1", "8:1", "4", true)
			fixtureDisk(t, r, "devices/virtual/block/md0", "9:0", "4", false)
			set := func(field, value string) {
				if e := r.WriteFile(disk+"/"+field, []byte(value+"\n"), 0600); e != nil {
					t.Fatal(e)
				}
			}
			if tc.mode != "missing" {
				set("diskseq", "99571")
			}
			calls := 0
			q := &healthRequest{name: "sda", collector: syntheticHealth(func(ctx context.Context, id DiskIdentity) (HealthObservation, error) {
				calls++
				if id != (DiskIdentity{"sda", "8:0", 99571}) {
					t.Fatal(id)
				}
				if _, ok := ctx.Deadline(); !ok {
					t.Fatal("missing deadline")
				}
				o := HealthObservation{Identity: id, ObservedAt: time.Now(), Status: "passed"}
				switch tc.mode {
				case "reuse":
					set("diskseq", "99572")
				case "renumber":
					set("dev", "8:16")
				case "mismatch":
					o.Identity.Sequence++
				case "failed", "denied", "unsupported":
					o.Status = tc.mode
				case "malformed":
					o.Status = "/dev/SECRET"
				case "stale":
					o.ObservedAt = o.ObservedAt.Add(-time.Minute)
				case "future":
					o.ObservedAt = o.ObservedAt.Add(time.Minute)
				case "timeout":
					return o, context.DeadlineExceeded
				}
				return o, nil
			})}
			mounts := []mountInfo{{device: "8:0", mode: MountReadOnly}}
			switch tc.mode {
			case "partial":
				mounts = nil
			case "legacy":
				q = nil
			case "none":
				q.collector = nil
			case "partition":
				q.name = "sda1"
			case "virtual":
				q.name = "md0"
			}
			inv, e := sampleInventory(t.Context(), r, mounts, q)
			if e != nil || calls != tc.calls || len(inv.Devices) != 3 {
				t.Fatal(e, calls, inv)
			}
			raw, _ := json.Marshal(inv)
			for _, s := range []string{"99571", "devices/", "SECRET", `"8:0"`} {
				if strings.Contains(string(raw), s) {
					t.Fatal(string(raw))
				}
			}
			for _, d := range inv.Devices {
				if d.Name == "sda" && (d.Size == nil || *d.Size != 4096) {
					t.Fatal("capacity changed", d)
				}
				if d.Name != "sda" || tc.want == "" {
					if d.Health != nil {
						t.Fatal(string(raw))
					}
					continue
				}
				if d.Health == nil || d.Health.Status != tc.want || (d.Health.ObservedAt != nil) != (tc.want == "passed" || tc.want == "failed") {
					t.Fatal(string(raw))
				}
			}
		})
	}
}

type stuckHealth struct {
	fakeProvider
	started, release chan struct{}
}

func (p *stuckHealth) HealthInventory(context.Context, string) (Inventory, error) {
	close(p.started)
	<-p.release
	return Inventory{}, nil
}
func TestHealthSlot(t *testing.T) {
	p := &stuckHealth{started: make(chan struct{}), release: make(chan struct{})}
	s := NewService(p)
	ctx, cancel := context.WithCancel(t.Context())
	done := make(chan error, 1)
	go func() { _, e := s.HealthInventory(ctx, "sda"); done <- e }()
	<-p.started
	cancel()
	select {
	case err := <-done:
		if err == nil {
			t.Fatal("cancel")
		}
	case <-time.After(time.Second):
		t.Fatal("blocked caller")
	}
	if _, err := s.HealthInventory(t.Context(), "sda"); err == nil {
		t.Fatal("overlap")
	}
	close(p.release)
	limit := time.Now().Add(time.Second)
	for s.checkingHealth.Load() {
		if time.Now().After(limit) {
			t.Fatal("slot retained")
		}
		time.Sleep(time.Millisecond)
	}
}

func TestHealthWire(t *testing.T) {
	id := DiskIdentity{"sda", "8:0", 31}
	now := time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC)
	warning, zero := true, 0
	o := HealthObservation{Identity: id, ObservedAt: now, Status: "passed", HistoryWarning: &warning, TemperatureC: &zero}
	check := func(h DeviceHealth, want string) {
		t.Helper()
		raw, err := json.Marshal(h)
		if err != nil || string(raw) != want {
			t.Fatal(string(raw), err)
		}
	}
	project := func() DeviceHealth { return o.Project(id, now, now) }
	h := project()
	check(h, `{"current_verdict":"passed","history_warning":true,"temperature_c":0,"status":"passed","observed_at":"2026-01-02T03:04:05Z"}`)
	warning = false
	check(project(), `{"current_verdict":"passed","temperature_c":0,"status":"passed","observed_at":"2026-01-02T03:04:05Z"}`)
	check(h.ForResponse(now, now.Add(4*time.Second), false), `{"status":"stale"}`)
	check(h.ForResponse(now, now, true), `{"status":"partial"}`)
	o.Status = "denied"
	check(project(), `{"status":"denied"}`)
	o.Status = "standby"
	check(project(), `{"status":"standby","observed_at":"2026-01-02T03:04:05Z"}`)
	o.TemperatureC = nil
	o.HistoryWarning = nil
	o.Status = "failed"
	check(project(), `{"current_verdict":"failed","status":"failed","observed_at":"2026-01-02T03:04:05Z"}`)
	h.CurrentVerdict = "failed"
	check(h.ForResponse(now, now, false), `{"status":"unknown"}`)
}

func TestHealthTemperatureBounds(t *testing.T) {
	now := time.Now()
	for _, v := range []int{-129, -128, 0, 254, 255, 999999} {
		h := DeviceHealth{Status: "passed", CurrentVerdict: "passed", ObservedAt: &now, TemperatureC: &v}
		got := h.ForResponse(now, now, false)
		valid := v >= -128 && v <= 254
		if got.Status != "passed" || (got.TemperatureC != nil) != valid || valid && *got.TemperatureC != v {
			t.Errorf("temperature %d, projected %v", v, got.TemperatureC)
		}
	}
}

func TestIncompleteFailureBinding(t *testing.T) {
	for _, replace := range []bool{false, true} {
		root := fixtureSys(t)
		const disk = "devices/block/sda"
		fixtureDisk(t, root, disk, "8:0", "8", false)
		seq := func(value string) {
			if err := root.WriteFile(disk+"/diskseq", []byte(value+"\n"), 0600); err != nil {
				t.Fatal(err)
			}
		}
		seq("17")
		called := false
		source := HealthSource(func(ctx context.Context, id DiskIdentity) (HealthCapture, error) {
			called = true
			if replace {
				seq("18")
			}
			return HealthCapture{
				Identity: DiskIdentity{Name: "sda", Number: "8:0", Sequence: 17},
				Raw:      []byte(`{"json_format_version":[1,0],"smartctl":{"version":[7,4],"exit_status":12},"device":{"type":"ata","protocol":"ATA"},"smart_status":{"passed":false}}`),
				Outcome:  diskhealth.Outcome{Exited: true, ExitCode: 12}, ObservedAt: time.Now(),
			}, nil
		})
		inv, err := sampleInventory(t.Context(), root, []mountInfo{{device: "8:0", mode: MountReadOnly}}, &healthRequest{name: "sda", collector: source})
		if err != nil || !called || len(inv.Devices) != 1 || inv.Devices[0].Health == nil {
			t.Fatal(err, inv)
		}
		h := *inv.Devices[0].Health
		if replace {
			if !inv.Partial || h.Status != "unknown" || h.CurrentVerdict != "" || h.ObservedAt != nil {
				t.Fatal(h)
			}
		} else if inv.Partial || h.Status != "partial" || h.CurrentVerdict != "failed" || h.ObservedAt == nil {
			t.Fatal(h)
		}
	}
}
