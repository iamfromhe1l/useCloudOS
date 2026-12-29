package system

import (
	"context"
	"sync/atomic"
	"time"

	"usecloudos/backend/internal/upshealth"
)

// UPSGeneration is an opaque identity allocated once per synthetic source epoch.
// A source must return its own generation, independently of the expected one.
type UPSGeneration struct{ marker byte }

type UPSSample struct {
	Generation     *UPSGeneration
	Status         string
	Flags          []string
	ObservedAt     time.Time
	ChargePercent  *float64
	RuntimeSeconds *int
}

type UPSView struct {
	Status         string     `json:"status"`
	Flags          []string   `json:"flags,omitempty"`
	ObservedAt     *time.Time `json:"observedAt,omitempty"`
	ChargePercent  *float64   `json:"chargePercent,omitempty"`
	RuntimeSeconds *int       `json:"runtimeSeconds,omitempty"`
}

type upsBinding struct {
	generation *UPSGeneration
	read       func(context.Context) (UPSSample, error)
}

// UPSReader is shared by all requests. No source is installed by default.
type UPSReader struct {
	binding atomic.Pointer[upsBinding]
	busy    atomic.Bool
}

func (r *UPSReader) Bind(g *UPSGeneration, read func(context.Context) (UPSSample, error)) {
	if g == nil || read == nil {
		r.binding.Store(nil)
		return
	}
	r.binding.Store(&upsBinding{g, read})
}

type UPSObservation struct {
	reader  *UPSReader
	binding *upsBinding
	view    UPSView
}

const upsLimit = 3 * time.Second

func (r *UPSReader) Observe(ctx context.Context) UPSObservation {
	unavailable := UPSObservation{view: UPSView{Status: "unavailable"}}
	if r == nil || ctx.Err() != nil {
		return unavailable
	}
	b := r.binding.Load()
	if b == nil || !r.busy.CompareAndSwap(false, true) {
		return unavailable
	}
	start := time.Now()
	ctx, cancel := context.WithTimeout(ctx, upsLimit)
	defer cancel()
	done := make(chan UPSView, 1)
	go func() {
		view := UPSView{Status: "unavailable"}
		if ctx.Err() == nil && b == r.binding.Load() {
			sample, err := b.read(ctx)
			if err != nil {
				view.Status = "error"
			} else if sample.Generation == b.generation {
				view = projectUPS(sample, start, time.Now())
			}
		}
		// A timed-out caller cannot free a slot still occupied by a stalled source.
		r.busy.Store(false)
		done <- view
	}()
	select {
	case view := <-done:
		if ctx.Err() == nil && time.Since(start) < upsLimit {
			return UPSObservation{r, b, view}
		}
	case <-ctx.Done():
	}
	return UPSObservation{view: UPSView{Status: "timeout"}}
}

// ForResponse runs after the last blocking session check. A rebind, even back
// to the original source, invalidates any in-flight observation.
func (o UPSObservation) ForResponse(now time.Time) UPSView {
	if o.reader != nil && o.binding != o.reader.binding.Load() {
		return UPSView{Status: "unavailable"}
	}
	if t := o.view.ObservedAt; t != nil && (now.Before(*t) || now.Sub(*t) > upsLimit) {
		return UPSView{Status: "stale"}
	}
	if o.view.Status == "" {
		return UPSView{Status: "unknown"}
	}
	return o.view
}

func projectUPS(s UPSSample, start, end time.Time) UPSView {
	unknown := UPSView{Status: "unknown"}
	switch s.Status {
	case "unavailable", "unsupported", "timeout", "error", "stale":
		return UPSView{Status: s.Status}
	case "observed", "unknown":
		if len(s.Flags) == 0 {
			return unknown
		}
	default:
		return unknown
	}
	if s.ObservedAt.IsZero() || s.ObservedAt.After(end) {
		return unknown
	}
	if s.ObservedAt.Before(start) {
		return UPSView{Status: "stale"}
	}
	if len(s.Flags) > 14 {
		return unknown
	}
	seen := map[string]bool{}
	for _, f := range s.Flags {
		switch f {
		case "OL", "OB", "LB", "RB", "CHRG", "DISCHRG", "BYPASS", "OFF", "FSD", "ALARM", "OVER", "HB", "CAL", "TRIM", "BOOST":
		default:
			return unknown // includes WAIT
		}
		if seen[f] || s.Status == "unknown" && !upsWarning(f) {
			return unknown
		}
		seen[f] = true
	}
	if seen["LB"] && seen["HB"] || seen["CHRG"] && seen["DISCHRG"] || seen["TRIM"] && seen["BOOST"] {
		return unknown
	}
	at := s.ObservedAt.UTC()
	v := UPSView{Status: s.Status, ObservedAt: &at, Flags: append([]string(nil), s.Flags...)}
	if s.Status == "unknown" {
		return v
	}
	if seen["OL"] == seen["OB"] {
		return unknown
	}
	if p := s.ChargePercent; p != nil {
		if !(*p >= 0 && *p <= 100) {
			return unknown
		}
		value := *p
		v.ChargePercent = &value
	}
	if p := s.RuntimeSeconds; p != nil {
		if *p < 0 || *p > upshealth.MaxRuntimeSeconds {
			return unknown
		}
		value := *p
		v.RuntimeSeconds = &value
	}
	return v
}
