package diskhealth_test

import (
	"bytes"
	"encoding/json/v2"
	"fmt"
	"strings"
	"testing"

	dh "usecloudos/backend/internal/diskhealth"
)

const (
	ata    = `"device":{"type":"ata","protocol":"ATA","name":"/dev/private"}`
	nvme   = `"device":{"type":"nvme","protocol":"NVMe"}`
	scsi   = `"device":{"type":"scsi","protocol":"SCSI"}`
	pass   = `,"smart_status":{"passed":true}`
	fail   = `,"smart_status":{"passed":false}`
	goodNV = `,"smart_status":{"passed":true,"nvme":{"value":0}}`
	badNV  = `,"smart_status":{"passed":false,"nvme":{"value":8,"media_read_only":true,"other":0}}`
)

func sample(code int, fields string) []byte {
	return []byte(fmt.Sprintf(`{"json_format_version":[1,0],"smartctl":{"version":[7,4],"exit_status":%d,"argv":["private"]},"serial_number":"private",%s}`, code, fields))
}

func exit(code int) dh.Outcome { return dh.Outcome{Exited: true, ExitCode: code} }

func TestHealth(t *testing.T) {
	for _, tt := range []struct {
		name    string
		code    int
		fields  string
		status  dh.Status
		current dh.Verdict
		history dh.History
		reason  dh.Reason
	}{
		{"pass", 0, ata + pass, dh.Available, dh.Passed, dh.HistoryUnknown, dh.Observed},
		{"present", 8, ata + fail, dh.Available, dh.Failed, dh.HistoryUnknown, dh.Observed},
		{"threshold", 16, ata + pass, dh.Available, dh.Failed, dh.HistoryUnknown, dh.Observed},
		{"past", 32, ata + pass, dh.Available, dh.Passed, dh.Recorded, dh.Observed},
		{"errors", 64, ata + pass, dh.Available, dh.Passed, dh.Recorded, dh.Observed},
		{"self test", 128, ata + pass, dh.Available, dh.Passed, dh.Recorded, dh.Observed},
		{"missing", 0, ata, dh.Incomplete, dh.Unknown, dh.HistoryUnknown, dh.MissingHealth},
		{"missing with error log", 64, ata, dh.Incomplete, dh.Unknown, dh.Recorded, dh.MissingHealth},
		{"threshold only", 16, ata, dh.Incomplete, dh.Failed, dh.HistoryUnknown, dh.MissingHealth},
		{"read failure", 4, ata + pass + `,"temperature":{"current":33}`, dh.Incomplete, dh.Unknown, dh.HistoryUnknown, dh.CollectionError},
		{"failure and incomplete", 12, ata + fail, dh.Incomplete, dh.Failed, dh.HistoryUnknown, dh.CollectionError},
		{"threshold and incomplete", 20, ata + pass, dh.Incomplete, dh.Failed, dh.HistoryUnknown, dh.CollectionError},
		{"present and logged", 200, ata + fail, dh.Available, dh.Failed, dh.Recorded, dh.Observed},
		{"command error", 1, ata + pass, dh.Unavailable, dh.Unknown, dh.HistoryUnknown, dh.CollectionError},
		{"ambiguous open", 2, ata + `,"power_mode":"STANDBY"`, dh.Unavailable, dh.Unknown, dh.HistoryUnknown, dh.CollectionError},
		{"USB", 0, `"device":{"type":"usb","protocol":"ATA"}` + pass, dh.Unsupported, dh.Unknown, dh.HistoryUnknown, dh.UnsupportedDevice},
		{"disabled", 0, ata + pass + `,"smart_support":{"enabled":false}`, dh.Unsupported, dh.Unknown, dh.HistoryUnknown, dh.UnsupportedDevice},
		{"unsupported", 0, ata + pass + `,"smart_support":{"available":false}`, dh.Unsupported, dh.Unknown, dh.HistoryUnknown, dh.UnsupportedDevice},
		{"nvme no temp", 0, nvme + goodNV, dh.Available, dh.Passed, dh.HistoryUnknown, dh.Observed},
		{"nvme no warning byte", 0, nvme + pass, dh.Incomplete, dh.Unknown, dh.HistoryUnknown, dh.MissingHealth},
		{"nvme read only", 8, nvme + badNV, dh.Available, dh.Failed, dh.HistoryUnknown, dh.Observed},
		{"nvme partial failure", 12, nvme + badNV, dh.Incomplete, dh.Failed, dh.HistoryUnknown, dh.CollectionError},
		{"SCSI", 0, scsi + pass, dh.Available, dh.Passed, dh.HistoryUnknown, dh.Observed},
		{"SCSI exception", 8, scsi + `,"smart_status":{"passed":false,"scsi":{"asc":93,"ascq":1}}`, dh.Available, dh.Failed, dh.HistoryUnknown, dh.Observed},
		{"not ATA", 32, scsi + pass, dh.Unsupported, dh.Unknown, dh.HistoryUnknown, dh.UnsupportedFormat},
	} {
		t.Run(tt.name, func(t *testing.T) {
			got := dh.Normalize(sample(tt.code, tt.fields), exit(tt.code))
			want := dh.Report{Status: tt.status, Current: tt.current, History: tt.history, Reason: tt.reason}
			if got != want {
				t.Fatalf("got %+v want %+v", got, want)
			}
		})
	}
}

func TestOutcome(t *testing.T) {
	skip := exit(2)
	skip.StandbyConfirmed = true
	for _, tt := range []struct {
		raw    []byte
		out    dh.Outcome
		status dh.Status
		reason dh.Reason
	}{
		{nil, skip, dh.Standby, dh.LowPower},
		{sample(2, ata), skip, dh.Standby, dh.LowPower},
		{sample(2, ata+pass), skip, dh.Invalid, dh.Conflict},
		{nil, exit(2), dh.Unavailable, dh.CollectionError},
		{nil, dh.Outcome{Exited: true, StandbyConfirmed: true}, dh.Invalid, dh.Conflict},
		{sample(0, ata+pass), exit(2), dh.Invalid, dh.Conflict},
		{sample(0, ata+pass), dh.Outcome{}, dh.Unavailable, dh.ProcessError},
		{nil, exit(-1), dh.Unavailable, dh.ProcessError},
		{nil, exit(256), dh.Unavailable, dh.ProcessError},
	} {
		if r := dh.Normalize(tt.raw, tt.out); r != (dh.Report{Status: tt.status, Reason: tt.reason, Current: dh.Unknown, History: dh.HistoryUnknown}) {
			t.Errorf("%+v: %+v", tt.out, r)
		}
	}
}

func TestProjection(t *testing.T) {
	for _, fields := range []string{ata + pass, nvme + goodNV + `,"nvme_smart_health_information_log":{"critical_warning":0,"temperature":0}`, scsi + pass} {
		r := dh.Normalize(sample(0, fields+`,"temperature":{"current":0}`), exit(0))
		b, err := json.Marshal(r)
		if err != nil || string(b) != `{"status":"available","current":"passed","history":"unknown","temperatureC":0,"reason":"observed"}` {
			t.Errorf("%s %v", b, err)
		}
	}
	r := dh.Normalize(sample(0, nvme+goodNV+`,"nvme_smart_health_information_log":{"critical_warning":0,"temperature":91}`), exit(0))
	if r.TemperatureC == nil || *r.TemperatureC != 91 || r.Current != dh.Passed {
		t.Fatal(r)
	}
}

func TestInvalid(t *testing.T) {
	for _, x := range []struct {
		code   int
		fields string
	}{
		{0, ata + fail}, {8, ata + pass}, {0, ata + pass + pass},
		{0, ata + pass + `,"log":{"x":1,"\u0078":2}`},
		{0, ata + pass + `,"Smart_Status":{"passed":false}`},
		{0, ata + `,"smart_status":{"passed":null}`},
		{0, ata + `,"smart_status":{"passed":"true"}`},
		{0, ata + pass + `,"temperature":{"current":-129}`},
		{0, scsi + pass + `,"temperature":{"current":255}`},
		{0, ata + pass + `,"temperature":{"current":1.5}`},
		{0, ata + goodNV}, {0, ata + pass + `,"nvme_smart_health_information_log":{"critical_warning":0}`},
		{0, nvme + badNV}, {8, nvme + goodNV},
		{0, nvme + `,"smart_status":{"passed":true,"nvme":{"value":0,"media_read_only":true}}`},
		{8, nvme + `,"smart_status":{"passed":false,"nvme":{"value":8,"other":64}}`},
		{8, nvme + badNV + `,"nvme_smart_health_information_log":{"critical_warning":4}`},
		{0, nvme + goodNV + `,"nvme_smart_health_information_log":{"critical_warning":0,"temperature":32},"temperature":{"current":33}`},
		{0, scsi + `,"smart_status":{"passed":true,"scsi":{"asc":93,"ascq":1}}`},
		{8, scsi + `,"smart_status":{"passed":false,"scsi":{"asc":93}}`},
	} {
		r := dh.Normalize(sample(x.code, x.fields), exit(x.code))
		if r.Status != dh.Invalid || r.Current != dh.Unknown || r.TemperatureC != nil || r.History != dh.HistoryUnknown {
			t.Errorf("%s: %+v", x.fields, r)
		}
	}
}

func TestBounds(t *testing.T) {
	raw := sample(0, ata+pass)
	maxed := append(bytes.Clone(raw), bytes.Repeat([]byte(" "), dh.MaxBytes-len(raw))...)
	if dh.Normalize(maxed, exit(0)).Current != dh.Passed || dh.Normalize(append(maxed, ' '), exit(0)).Reason != dh.TooLarge {
		t.Fatal("size boundary")
	}
	for _, b := range [][]byte{
		[]byte("{}"), raw[:len(raw)-1], append(bytes.Clone(raw), raw...),
		bytes.Replace(raw, []byte("private"), []byte{255}, 1),
		bytes.Replace(raw, []byte("[7,4]"), []byte("[7,4,0]"), 1),
		bytes.Replace(raw, []byte("exit_status"), []byte("code"), 1),
		sample(0, ata+pass+`,"aux":`+strings.Repeat("[", 32)+"0"+strings.Repeat("]", 32)),
	} {
		if r := dh.Normalize(b, exit(0)); r.Reason != dh.Malformed {
			t.Errorf("%+v", r)
		}
	}
	if r := dh.Normalize(bytes.Replace(raw, []byte("[7,4]"), []byte("[7,5]"), 1), exit(0)); r.Reason != dh.UnsupportedFormat {
		t.Fatal(r)
	}
}

func FuzzNormalize(f *testing.F) {
	f.Add(sample(0, ata+pass), uint8(0))
	f.Add(sample(8, nvme+badNV), uint8(8))
	f.Add([]byte("{"), uint8(2))
	f.Fuzz(func(t *testing.T, b []byte, code uint8) {
		r := dh.Normalize(b, exit(int(code)))
		if r.Current == dh.Passed && (r.Status != dh.Available || code&31 != 0) {
			t.Fatal(r)
		}
		if len(b) > dh.MaxBytes && r.Reason != dh.TooLarge {
			t.Fatal(r)
		}
		if out, err := json.Marshal(r); err != nil || len(out) > 160 || bytes.Contains(out, []byte("private")) {
			t.Fatal(r)
		}
	})
}
