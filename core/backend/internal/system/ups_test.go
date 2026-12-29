package system

import (
	"context"
	"encoding/json"
	"errors"
	"math"
	"testing"
	"time"
)

func TestUPSProjection(t *testing.T) {
	now := time.Now()
	zero, seconds := 0.0, 0
	s := UPSSample{Status: "observed", ObservedAt: now, ChargePercent: &zero, RuntimeSeconds: &seconds}
	for _, f := range []string{"OL", "OB", "LB", "RB", "CHRG", "DISCHRG", "BYPASS", "OFF", "FSD", "ALARM"} {
		s.Flags = []string{f}
		if f != "OL" && f != "OB" {
			s.Flags = append(s.Flags, "OL")
		}
		v := projectUPS(s, now, now)
		if v.Status != "observed" || v.Flags[0] != f || *v.ChargePercent != 0 || *v.RuntimeSeconds != 0 {
			t.Fatal(v)
		}
	}
	for _, flags := range [][]string{nil, {"WAIT"}, {"OL", "WAIT"}, {"OL", "OL"}, {"OL", "OB"}, {"LB"}, {"OB", "LB", "HB"}, {"OL", "TRIM", "BOOST"}, {"OL", "CHRG", "DISCHRG"}, {"OL", "private-host"}} {
		s.Flags = flags
		if b, _ := json.Marshal(projectUPS(s, now, now)); string(b) != `{"status":"unknown"}` {
			t.Fatal(string(b))
		}
	}
	s.Flags = []string{"OB", "LB"}
	for _, c := range []float64{math.NaN(), -1, 101, math.Inf(1)} {
		seconds = 0
		s.ChargePercent = &c
		if v := projectUPS(s, now, now); v.Status != "unknown" || v.ChargePercent != nil || v.RuntimeSeconds != nil {
			t.Fatal(v)
		}
	}
	for _, tc := range []struct {
		at   time.Time
		want string
	}{{time.Time{}, "unknown"}, {now.Add(time.Second), "unknown"}, {now.Add(-time.Second), "stale"}} {
		s.ObservedAt = tc.at
		if v := projectUPS(s, now, now); v.Status != tc.want || v.ObservedAt != nil || len(v.Flags) != 0 {
			t.Fatal(v)
		}
	}
	s.ObservedAt = now // Isolate status filtering from the preceding stale sample.
	for _, status := range []string{"unsupported", "unavailable", "timeout", "error", "stale", "unknown"} {
		s.Status = status
		if b, _ := json.Marshal(projectUPS(s, now, now)); string(b) != `{"status":"`+status+`"}` {
			t.Fatal(string(b))
		}
	}
}

func TestUPSBinding(t *testing.T) {
	r := new(UPSReader)
	g := new(UPSGeneration)
	read := func(context.Context) (UPSSample, error) {
		return UPSSample{Generation: g, Status: "observed", ObservedAt: time.Now(), Flags: []string{"OL"}}, nil
	}
	check := func(o UPSObservation, want string) {
		t.Helper()
		if v := o.ForResponse(time.Now()); v.Status != want || v.ObservedAt != nil || len(v.Flags) > 0 {
			t.Fatal(v)
		}
	}
	r.Bind(new(UPSGeneration), read)
	check(r.Observe(t.Context()), "unavailable")
	r.Bind(g, read)
	o := r.Observe(t.Context())
	if o.ForResponse(time.Now().Add(4*time.Second)).Status != "stale" {
		t.Fatal("expired")
	}
	r.Bind(nil, nil)
	r.Bind(g, read)
	check(o, "unavailable")
	r.Bind(g, func(ctx context.Context) (UPSSample, error) { r.Bind(nil, nil); return read(ctx) })
	check(r.Observe(t.Context()), "unavailable")
	r.Bind(g, func(context.Context) (UPSSample, error) { return UPSSample{}, errors.New("private-host") })
	check(r.Observe(t.Context()), "error")
}

func TestUPSCancelSlot(t *testing.T) {
	r := new(UPSReader)
	g := new(UPSGeneration)
	entered, release := make(chan struct{}), make(chan struct{})
	r.Bind(g, func(context.Context) (UPSSample, error) { close(entered); <-release; return UPSSample{}, nil })
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	done := make(chan UPSObservation, 1)
	go func() { done <- r.Observe(ctx) }()
	<-entered
	cancel()
	if (<-done).ForResponse(time.Now()).Status != "timeout" {
		t.Fatal("cancel")
	}
	if r.Observe(t.Context()).ForResponse(time.Now()).Status != "unavailable" {
		t.Fatal("slot released early")
	}
	close(release)
	until := time.Now().Add(time.Second)
	for r.busy.Load() && time.Now().Before(until) {
		time.Sleep(time.Millisecond)
	}
	if r.busy.Load() {
		t.Fatal("slot leak")
	}
}
