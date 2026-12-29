package system

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"time"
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
				o := HealthObservation{id, time.Now(), "passed"}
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
