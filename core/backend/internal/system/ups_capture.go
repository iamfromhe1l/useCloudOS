package system

import (
	"context"
	"time"

	"usecloudos/backend/internal/upshealth"
)

// UPSCapture is synthetic stdout plus independent capture evidence. The source
// must bound stdout before allocation. Never marshal, persist or log a capture.
type UPSCapture struct {
	Generation *UPSGeneration
	Outcome    upshealth.Outcome
	ObservedAt time.Time
	Stdout     []byte `json:"-"`
}

func (r *UPSReader) BindCapture(g *UPSGeneration, read func(context.Context) (UPSCapture, error)) {
	if read == nil {
		r.Bind(nil, nil)
		return
	}
	r.Bind(g, func(ctx context.Context) (UPSSample, error) {
		c, err := read(ctx)
		if err != nil || ctx.Err() != nil || c.Generation != g {
			return UPSSample{}, err
		}
		return normalizeUPS(c), nil
	})
}

var upsTokens = map[upshealth.Advisory]string{
	upshealth.ForcedShutdown: "FSD", upshealth.OutputOff: "OFF", upshealth.Alarm: "ALARM",
	upshealth.Overload: "OVER", upshealth.Bypass: "BYPASS", upshealth.LowBattery: "LB",
	upshealth.ReplaceBattery: "RB", upshealth.HighBattery: "HB", upshealth.Calibration: "CAL",
	upshealth.Discharging: "DISCHRG", upshealth.Charging: "CHRG", upshealth.Trim: "TRIM", upshealth.Boost: "BOOST",
}

func upsWarning(f string) bool {
	switch f {
	case "FSD", "OFF", "ALARM", "OVER", "BYPASS", "LB", "RB", "HB":
		return true
	}
	return false
}

func normalizeUPS(c UPSCapture) UPSSample {
	s := UPSSample{Generation: c.Generation, Status: "unknown"}
	p := upshealth.Normalize(c.Stdout, c.Outcome)
	switch p.Status {
	case upshealth.StatusStale, upshealth.StatusUnsupported, upshealth.StatusTimeout, upshealth.StatusUnavailable:
		s.Status = string(p.Status)
		return s
	}
	if c.Outcome != upshealth.Success {
		return s
	}
	switch p.Reason {
	case upshealth.Observed:
		if p.Status != upshealth.StatusAvailable {
			return s
		}
		switch p.Current {
		case upshealth.Online:
			s.Flags = []string{"OL"}
		case upshealth.OnBattery:
			s.Flags = []string{"OB"}
		default:
			return s
		}
		s.Status = "observed"
		s.ChargePercent = p.ChargePercent
		s.RuntimeSeconds = p.EstimatedRuntimeSeconds
	case upshealth.Conflict, upshealth.UnknownFlag, upshealth.InvalidMetric, upshealth.MissingInput:
	// Preserve only independent warnings, never infer an input or duration.
	default:
		return s
	}
	s.ObservedAt = c.ObservedAt
	for _, a := range p.Advisories {
		f := upsTokens[a]
		if s.Status == "observed" || upsWarning(f) {
			s.Flags = append(s.Flags, f)
		}
	}
	return s
}
