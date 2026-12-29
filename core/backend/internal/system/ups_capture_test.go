package system

import (
	"context"
	"strings"
	"testing"
	"time"

	"usecloudos/backend/internal/upshealth"
)

func TestUPSCaptureProjection(t *testing.T) {
	g := new(UPSGeneration)
	reader := new(UPSReader)
	for _, tc := range []struct{ raw, status, flags string }{
		{"OL OFF BYPASS DISCHRG", "observed", "OL OFF BYPASS DISCHRG"},
		{"OB CAL CHRG BOOST HB", "observed", "OB HB CAL CHRG BOOST"},
		{"OL OB RB LB HB CHRG", "unknown", "RB"},
		{"OL TRIM BOOST LB", "unknown", "LB"},
		{"OL CHRG DISCHRG OVER", "unknown", "OVER"},
		{"OL private ALARM", "unknown", "ALARM"},
		{"OL LB HB", "unknown", ""},
		{"OL\nbattery.runtime: 2678401", "unknown", ""},
		{"OB FSD\nbattery.charge: 101", "unknown", "FSD"},
		{"RB", "unknown", "RB"},
		{"WAIT", "unknown", ""},
		{"OL\nups.status: OB RB", "unknown", ""},
	} {
		t.Run(tc.raw, func(t *testing.T) {
			reader.BindCapture(g, func(context.Context) (UPSCapture, error) {
				return UPSCapture{g, upshealth.Success, time.Now(), []byte("ups.status: " + tc.raw + "\nbattery.charge.low: 5\n")}, nil
			})
			v := reader.Observe(t.Context()).ForResponse(time.Now())
			if v.Status != tc.status || strings.Join(v.Flags, " ") != tc.flags || (v.ObservedAt != nil) != (tc.flags != "") || v.ChargePercent != nil || v.RuntimeSeconds != nil {
				t.Fatal(v)
			}
		})
	}
	for _, tc := range []struct {
		outcome upshealth.Outcome
		epoch   *UPSGeneration
		offset  time.Duration
		want    string
	}{
		{upshealth.Success, new(UPSGeneration), 0, "unavailable"},
		{upshealth.Success, g, -time.Minute, "stale"},
		{upshealth.Success, g, time.Minute, "unknown"},
		{upshealth.Partial, g, 0, "unknown"},
		{upshealth.Stale, g, 0, "stale"},
		{upshealth.Timeout, g, 0, "timeout"},
		{upshealth.Unsupported, g, 0, "unsupported"},
		{"", g, 0, "unavailable"},
	} {
		reader.BindCapture(g, func(context.Context) (UPSCapture, error) {
			return UPSCapture{tc.epoch, tc.outcome, time.Now().Add(tc.offset), []byte("ups.status: OL OB RB\nbattery.charge: 50\n")}, nil
		})
		v := reader.Observe(t.Context()).ForResponse(time.Now())
		if v.Status != tc.want || v.ObservedAt != nil || len(v.Flags) > 0 || v.ChargePercent != nil || v.RuntimeSeconds != nil {
			t.Fatal(v)
		}
	}
}
