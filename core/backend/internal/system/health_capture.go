package system

import (
	"context"
	"time"

	"usecloudos/backend/internal/diskhealth"
)

// HealthCapture is one independently identified, timestamped capture. The
// source must cap acquisition at diskhealth.MaxBytes and flag any truncation,
// even if the prefix parses. Raw JSON and outcome are never API inputs.
type HealthCapture struct {
	Identity   DiskIdentity
	ObservedAt time.Time
	Raw        []byte `json:"-"`
	Outcome    diskhealth.Outcome
	Truncated  bool
}

// HealthSource adapts supplied observations only. No command, path lookup,
// scheduling or production source is provided here.
type HealthSource func(context.Context, DiskIdentity) (HealthCapture, error)

func (source HealthSource) ReadHealth(ctx context.Context, id DiskIdentity) (HealthObservation, error) {
	if source == nil || ctx.Err() != nil || id.Sequence == 0 || !ValidDeviceName(id.Name) || id.Number == "" {
		return HealthObservation{}, errUnavailable
	}
	c, err := source(ctx, id)
	if err != nil {
		return HealthObservation{}, err
	}
	if ctx.Err() != nil {
		return HealthObservation{}, ctx.Err()
	}
	o := HealthObservation{Identity: c.Identity, Status: "unknown"}
	if c.Identity != id || c.Truncated || len(c.Raw) > diskhealth.MaxBytes {
		return o, nil
	}
	r := diskhealth.Normalize(c.Raw, c.Outcome)
	switch r.Status {
	case diskhealth.Available:
		if r.Current != diskhealth.Passed && r.Current != diskhealth.Failed {
			return o, nil
		}
		o.Status = string(r.Current)
		o.ObservedAt = c.ObservedAt
		o.TemperatureC = r.TemperatureC
		if r.History == diskhealth.Recorded {
			warning := true
			o.HistoryWarning = &warning
		}
	case diskhealth.Incomplete:
		o.Status = "partial"
		// Only confirmed failure survives an incomplete report. Neither
		// history nor temperature is projected, even if present in the prefix.
		if r.Current == diskhealth.Failed {
			o.confirmedFailure = true
			o.ObservedAt = c.ObservedAt
		}
	case diskhealth.Standby:
		o.Status = "standby"
		o.ObservedAt = c.ObservedAt
	case diskhealth.Unsupported:
		o.Status = "unsupported"
	case diskhealth.Unavailable:
		o.Status = "unavailable"
	}
	return o, ctx.Err()
}

// Project requires a stable inventory identity rechecked by the provider.
func (o HealthObservation) Project(id DiskIdentity, start, end time.Time) DeviceHealth {
	if o.Identity != id {
		return DeviceHealth{Status: "unknown"}
	}
	h := DeviceHealth{Status: o.Status, ObservedAt: &o.ObservedAt, HistoryWarning: o.HistoryWarning, TemperatureC: o.TemperatureC}
	if o.Status == "passed" || o.Status == "failed" {
		h.CurrentVerdict = o.Status
	}
	if o.Status == "partial" && o.confirmedFailure {
		h.confirmedFailure = true
		h.CurrentVerdict = "failed"
	}
	return h.ForResponse(start, end, false)
}
