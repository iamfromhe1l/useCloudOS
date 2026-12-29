package upshealth_test

import (
	"encoding/json/v2"
	"fmt"
	"slices"
	"strings"
	"testing"

	u "usecloudos/backend/internal/upshealth"
)

func read(s string) u.Report { return u.Normalize([]byte(s), u.Success) }

func TestInputAndAdvisories(t *testing.T) {
	for _, tt := range []struct {
		flags      string
		status     u.Status
		current    u.Current
		reason     u.Reason
		advisories []u.Advisory
	}{
		{"OL", u.StatusAvailable, u.Online, u.Observed, nil},
		{"OB", u.StatusAvailable, u.OnBattery, u.Observed, nil},
		{"OL DISCHRG", u.StatusAvailable, u.Online, u.Observed, []u.Advisory{u.Discharging}},
		{"OB LB", u.StatusAvailable, u.OnBattery, u.Observed, []u.Advisory{u.LowBattery}},
		{"OL LB RB", u.StatusAvailable, u.Online, u.Observed, []u.Advisory{u.LowBattery, u.ReplaceBattery}},
		{"OL LB HB RB", u.StatusInvalid, u.Unknown, u.Conflict, []u.Advisory{u.ReplaceBattery}},
		{"OL OB", u.StatusInvalid, u.Unknown, u.Conflict, nil},
		{"ALARM", u.StatusIncomplete, u.Unknown, u.MissingInput, []u.Advisory{u.Alarm}},
		{"OL BYPASS", u.StatusAvailable, u.Online, u.Observed, []u.Advisory{u.Bypass}},
		{"OL CHRG", u.StatusAvailable, u.Online, u.Observed, []u.Advisory{u.Charging}},
		{"OB DISCHRG LB RB", u.StatusAvailable, u.OnBattery, u.Observed, []u.Advisory{u.LowBattery, u.ReplaceBattery, u.Discharging}},
		{"RB LB FSD OB ALARM OVER", u.StatusAvailable, u.OnBattery, u.Observed, []u.Advisory{u.ForcedShutdown, u.Alarm, u.Overload, u.LowBattery, u.ReplaceBattery}},
		{"OL BYPASS ALARM", u.StatusAvailable, u.Online, u.Observed, []u.Advisory{u.Alarm, u.Bypass}},
		{"OFF OL", u.StatusAvailable, u.Online, u.Observed, []u.Advisory{u.OutputOff}},
		{"OL TRIM HB", u.StatusAvailable, u.Online, u.Observed, []u.Advisory{u.HighBattery, u.Trim}},
		{" OL  BOOST CAL DISCHRG ", u.StatusAvailable, u.Online, u.Observed, []u.Advisory{u.Calibration, u.Discharging, u.Boost}},
		{"FSD", u.StatusIncomplete, u.Unknown, u.MissingInput, []u.Advisory{u.ForcedShutdown}},
		{"OFF", u.StatusIncomplete, u.Unknown, u.MissingInput, []u.Advisory{u.OutputOff}},
		{"WAIT", u.StatusWaiting, u.Unknown, u.Initializing, nil},
		{"WAIT OL", u.StatusInvalid, u.Unknown, u.Conflict, nil},
		{"OL OB LB", u.StatusInvalid, u.Unknown, u.Conflict, []u.Advisory{u.LowBattery}},
		{"OL TRIM BOOST", u.StatusInvalid, u.Unknown, u.Conflict, nil},
		{"OB HB LB", u.StatusInvalid, u.Unknown, u.Conflict, nil},
		{"OL CHRG DISCHRG", u.StatusInvalid, u.Unknown, u.Conflict, nil},
		{"OL FSD X-FUTURE", u.StatusIncomplete, u.Unknown, u.UnknownFlag, []u.Advisory{u.ForcedShutdown}},
		{"UNKNOWN", u.StatusIncomplete, u.Unknown, u.UnknownFlag, nil},
		{"OL\u00a0", u.StatusIncomplete, u.Unknown, u.UnknownFlag, nil},
		{"", u.StatusIncomplete, u.Unknown, u.MissingStatus, nil},
	} {
		t.Run(tt.flags, func(t *testing.T) {
			r := read("ups.status: " + tt.flags + "\n")
			if r.Status != tt.status || r.Current != tt.current || r.Reason != tt.reason || !slices.Equal(r.Advisories, tt.advisories) || r.ChargePercent != nil || r.EstimatedRuntimeSeconds != nil {
				t.Fatalf("%+v", r)
			}
		})
	}
}

func TestSourceDominatesStdout(t *testing.T) {
	for _, tt := range []struct {
		out    u.Outcome
		status u.Status
	}{
		{u.Stale, u.StatusStale}, {u.Timeout, u.StatusTimeout}, {u.Partial, u.StatusIncomplete},
		{u.Unsupported, u.StatusUnsupported}, {u.Unavailable, u.StatusUnavailable}, {"", u.StatusUnavailable}, {"REDACT", u.StatusUnavailable},
	} {
		for _, s := range []string{"ups.status: OL\nbattery.charge: 100\nbattery.runtime: 1000\n", "Error: Data stale\n", "ups.status: OB LB FSD\n"} {
			r := u.Normalize([]byte(s), tt.out)
			if r.Status != tt.status || r.Current != u.Unknown || r.ChargePercent != nil || r.EstimatedRuntimeSeconds != nil || len(r.Advisories) != 0 {
				t.Fatal(r)
			}
		}
	}
}

func TestProjection(t *testing.T) {
	const input = "ups.status: OL CHRG\r\nbattery.charger.status: charging\r\nbattery.charge: 0.00\r\nbattery.runtime: 0\r\n" +
		"device.serial: REDACT\r\nups.alarm: REDACT: private address\r\ndriver.parameter.port: /dev/REDACT\r\n" +
		"device.mac: 00:11:22:33:44:55\r\nups.model: REDACT@private-host\r\n"
	b, err := json.Marshal(read(input))
	if err != nil || string(b) != `{"status":"available","current":"online","advisories":["alarm","charging"],"chargePercent":0,"estimatedRuntimeSeconds":0,"reason":"observed"}` {
		t.Fatalf("%s %v", b, err)
	}
	for _, s := range []string{"battery.charge.approx: <85\n", "battery.runtime.low: 10\n", "ups.alarm: \n"} {
		r := read("ups.status: OL\n" + s)
		if r.Current != u.Online || len(r.Advisories) != 0 || r.ChargePercent != nil || r.EstimatedRuntimeSeconds != nil {
			t.Fatal(r)
		}
	}
}

func TestCharger(t *testing.T) {
	r := read("ups.status: OB\nbattery.charger.status: discharging\n")
	if !slices.Equal(r.Advisories, []u.Advisory{u.Discharging}) {
		t.Fatal(r)
	}
	for _, s := range []string{"discharging", "resting", "floating", "future", ""} {
		r = read("ups.status: OL CHRG\nbattery.charger.status: " + s + "\n")
		if r.Current != u.Unknown || r.Status == u.StatusAvailable {
			t.Fatal(s, r)
		}
	}
}

func TestMetrics(t *testing.T) {
	for _, v := range []float64{0, 0.000001, 17.65, 99.999999, 100} {
		r := read(fmt.Sprintf("battery.charge: %.6f\nups.status: OB\nbattery.runtime: %d\n", v, u.MaxRuntimeSeconds))
		if r.ChargePercent == nil || *r.ChargePercent != v || r.EstimatedRuntimeSeconds == nil || *r.EstimatedRuntimeSeconds != u.MaxRuntimeSeconds {
			t.Fatal(r)
		}
	}
	for key, values := range map[string][]string{
		"battery.charge":  {"100.000001", "101", "-1", "+20", "1e1", ".4", "1.", "99.1234567", "-0", "NaN", "Inf", "56%", "20,5", "", " 1", "100 "},
		"battery.runtime": {"-1", "60.5", "1e3", "NaN", "20s", "", "999999999999", fmt.Sprint(u.MaxRuntimeSeconds + 1)},
	} {
		for _, v := range values {
			r := read("ups.status: OL LB\n" + key + ": " + v + "\n")
			if r.Current != u.Unknown || r.Reason != u.InvalidMetric || r.ChargePercent != nil || r.EstimatedRuntimeSeconds != nil || !slices.Contains(r.Advisories, u.LowBattery) {
				t.Fatal(key, v, r)
			}
		}
	}
}

func TestIncompleteAndMalformed(t *testing.T) {
	for _, s := range []string{"", "ups.status: OL", "battery.charge: 77.4\n", "ups.status: WAIT\nbattery.runtime: 100\n", "ups.status: OL EXT\nbattery.charge: 55\n"} {
		r := read(s)
		if r.Current != u.Unknown || r.Status == u.StatusAvailable || r.ChargePercent != nil || r.EstimatedRuntimeSeconds != nil {
			t.Fatal(r)
		}
	}
	for _, s := range []string{"ups.status: OL\n", "UPS.STATUS: OB\n", "ups.status: OB\n", "driver.x: a\ndriver.x: b\n", "battery.runtime: 0\nbattery.runtime: 0\n", "Error: Data stale\n", "Init SSL without certificate database\n", "ups.model: \xff\n", "ups.model: \x00\n", "ups.model: x\ry\n", "\n", "ups.status:OL\n", "ups..status: OB\n"} {
		if r := read("ups.status: OL\n" + s); r.Status != u.StatusInvalid || r.Current != u.Unknown {
			t.Fatal(r)
		}
	}
	if r := read("ups.status: OL OL\n"); r.Reason != u.Malformed {
		t.Fatal(r)
	}
}

func TestBounds(t *testing.T) {
	const ol = "ups.status: OL\n"
	var b strings.Builder
	b.WriteString(ol)
	for i := 1; i <= 64; i++ {
		key := fmt.Sprintf("var.%d: ", i)
		size := min(u.MaxLineBytes, u.MaxBytes-b.Len()-1)
		b.WriteString(key + strings.Repeat("x", size-len(key)) + "\n")
	}
	if b.Len() != u.MaxBytes || read(b.String()).Current != u.Online {
		t.Fatal("exact limit")
	}
	for _, s := range []string{b.String() + "\n", ol + "var.x: " + strings.Repeat("a", u.MaxLineBytes) + "\n", "ups.status: " + strings.Repeat("x", 65) + "\n"} {
		if r := read(s); r.Reason != u.LimitExceeded {
			t.Fatal(r)
		}
	}
	b.Reset()
	b.WriteString(ol)
	for i := 1; i < u.MaxLines; i++ {
		fmt.Fprintf(&b, "var.%d: x\n", i)
	}
	if read(b.String()).Current != u.Online || read(b.String()+"var.more: x\n").Reason != u.LimitExceeded {
		t.Fatal("line count")
	}
	b.Reset()
	b.WriteString("ups.status: OL")
	for i := 1; i < u.MaxTokens; i++ {
		fmt.Fprintf(&b, " future%d", i)
	}
	if read(b.String()+"\n").Reason != u.UnknownFlag || read(b.String()+" more\n").Reason != u.LimitExceeded {
		t.Fatal("token count")
	}
}

func FuzzNormalize(f *testing.F) {
	for _, s := range []string{"ups.status: OL\n", "ups.status: OB LB\nbattery.charge: 0\n", "ups.status: WAIT\n", "Error: Data stale\n", "ups.status: OL OB\n", "ups.status: OL\nups.alarm: REDACT\n"} {
		f.Add(s)
	}
	f.Fuzz(func(t *testing.T, s string) {
		r := read(s)
		if r.Current != u.Unknown && (r.Status != u.StatusAvailable || !strings.HasSuffix(s, "\n") || len(s) > u.MaxBytes) {
			t.Fatal(r)
		}
		if c := r.ChargePercent; c != nil && (*c < 0 || *c > 100) {
			t.Fatal(r)
		}
		if n := r.EstimatedRuntimeSeconds; n != nil && (*n < 0 || *n > u.MaxRuntimeSeconds) {
			t.Fatal(r)
		}
		if b, err := json.Marshal(r); err != nil || len(b) > 512 || strings.Contains(string(b), "REDACT") {
			t.Fatal("unsafe projection")
		}
	})
}

func TestMissingInputKeepsWarningWithoutMetrics(t *testing.T) {
	r := read("ups.status: RB\nbattery.charge: 75\nbattery.runtime: 900\n")
	if r.Status != u.StatusIncomplete || r.Reason != u.MissingInput || r.Current != u.Unknown ||
		!slices.Equal(r.Advisories, []u.Advisory{u.ReplaceBattery}) {
		t.Fatalf("unexpected input or advisories: %+v", r)
	}
	if r.ChargePercent != nil || r.EstimatedRuntimeSeconds != nil {
		t.Fatal("missing input retained battery metrics")
	}
}
