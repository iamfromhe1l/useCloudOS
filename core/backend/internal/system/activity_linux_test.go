package system

import (
	"context"
	"strings"
	"testing"
	"time"
)

func TestActivity(t *testing.T) {
	for _, scenario := range []string{"ok", "format", "reset", "overflow", "missing", "malformed", "short", "delay", "replace", "hotplug", "rename", "cancel"} {
		t.Run(scenario, func(t *testing.T) {
			r := fixtureSys(t)
			const disk = "devices/block/sda"
			fixtureDisk(t, r, disk, "8:0", "20", false)
			fixtureDisk(t, r, disk+"/sda1", "8:1", "10", true)
			put := func(file, raw string) {
				if e := r.WriteFile(disk+"/"+file, []byte(raw+"\n"), 0600); e != nil {
					t.Fatal(e)
				}
			}
			if scenario != "missing" {
				put("diskseq", "7")
			}
			const base = "1 0 10 0 1 0 12 0 0 0 0"
			put("stat", base)
			put("sda1/stat", base)
			clock := time.Now()
			ctx, cancel := context.WithCancel(t.Context())
			defer cancel()
			result, e := measure(ctx, r, func() time.Time { return clock }, func(_ context.Context, d time.Duration) error {
				if d != time.Second {
					t.Fatal(d)
				}
				clock = clock.Add(d)
				put("stat", "2 0 14 0 2 0 20 0 0 0 0")
				switch scenario {
				case "format":
					put("stat", base+" 0 0 0 0")
				case "reset":
					put("stat", strings.Replace(base, "10", "9", 1))
				case "overflow":
					put("stat", strings.Replace(base, "10", "18446744073709551615", 1))
				case "malformed":
					put("stat", base+" x 0 0 0")
				case "short":
					put("stat", "1 2 3")
				case "delay":
					clock = clock.Add(2 * time.Second)
				case "replace":
					put("diskseq", "8")
				case "hotplug":
					fixtureDisk(t, r, "devices/block/sdb", "8:2", "4", false)
				case "rename":
					if e := r.Rename("class/block/sda", "class/block/sdb"); e != nil {
						t.Fatal(e)
					}
				case "cancel":
					cancel()
				}
				return nil
			})
			switch scenario {
			case "hotplug", "rename", "cancel":
				if e == nil || len(result.Devices) > 0 {
					t.Fatal(result, e)
				}
			case "ok":
				if e != nil || len(result.Devices) != 2 || result.Devices[0].Name != "sda" || *result.Devices[0].Rate != (Rate{1000, 2048, 4096}) || *result.Devices[1].Rate != (Rate{1000, 0, 0}) {
					t.Fatal(result, e)
				}
			default:
				if e != nil || result.Devices[0].Rate != nil {
					t.Fatal(result, e)
				}
			}
		})
	}
}

type heldActivity struct {
	fakeProvider
	started chan struct{}
}

func (p *heldActivity) Activity(ctx context.Context) (Activity, error) {
	close(p.started)
	<-ctx.Done()
	return Activity{}, ctx.Err()
}
func TestActivityBusy(t *testing.T) {
	p := &heldActivity{started: make(chan struct{})}
	s := NewService(p)
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	done := make(chan error, 1)
	go func() { _, err := s.Activity(ctx); done <- err }()
	<-p.started
	if _, e := s.Activity(t.Context()); e == nil {
		t.Fatal("concurrent admission")
	}
	cancel()
	if <-done == nil || s.measuring.Load() {
		t.Fatal("cancel")
	}
}

func TestActivityInterval(t *testing.T) {
	a := sample{at: time.Now(), seq: 1, fields: 17}
	b := a
	b.at = a.at.Add(1500 * time.Millisecond)
	b.read = 3
	b.write = 1
	if got := rates(a, b); got == nil || *got != (Rate{1500, 1024, 341}) {
		t.Fatal(got)
	}
	b.at = a.at.Add(-time.Second)
	if rates(a, b) != nil {
		t.Fatal("non-positive time")
	}
}
