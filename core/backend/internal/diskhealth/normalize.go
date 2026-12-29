// Package diskhealth normalizes an already captured smartctl 7.4 report.
// It neither selects a device nor runs a command. Protocol is a decoder
// selector, not evidence of transport, device identity or wake safety.
//
// See https://manpages.debian.org/trixie/smartmontools/smartctl.8.en.html
// (-n, -H, EXIT STATUS) and smartmontools RELEASE_7_4 *print.cpp.
package diskhealth

import (
	"bytes"
	"encoding/json/jsontext"
	"encoding/json/v2"
	"io"
	"strings"
)

const MaxBytes = 64 << 10

// Outcome must come from the collector, never from the document. Exited
// means a normal process exit with an actual code, including nonzero codes.
// StandbyConfirmed requires separate evidence of a low-power skip with
// the default -n code 2. A message, exit 2 or a requested -n is insufficient.
type Outcome struct {
	Exited           bool
	ExitCode         int
	StandbyConfirmed bool
}

type Status string
type Verdict string
type History string
type Reason string

const (
	Available   Status = "available"
	Incomplete  Status = "incomplete"
	Unavailable Status = "unavailable"
	Standby     Status = "standby"
	Unsupported Status = "unsupported"
	Invalid     Status = "invalid"

	Passed  Verdict = "passed"
	Failed  Verdict = "failed"
	Unknown Verdict = "unknown"

	Recorded       History = "recorded"
	HistoryUnknown History = "unknown"

	Observed          Reason = "observed"
	ProcessError      Reason = "process_error"
	CollectionError   Reason = "collection_error"
	LowPower          Reason = "low_power"
	MissingHealth     Reason = "missing_health"
	UnsupportedFormat Reason = "unsupported_format"
	UnsupportedDevice Reason = "unsupported_device"
	Malformed         Reason = "malformed"
	TooLarge          Reason = "too_large"
	Conflict          Reason = "conflict"
)

// Report contains no source strings. Status describes collection, not health.
// Recorded signals ATA historical/log bits. Their absence cannot establish
// clean history because the request and coverage of logs are unknown.
type Report struct {
	Status       Status  `json:"status"`
	Current      Verdict `json:"current"`
	History      History `json:"history"`
	TemperatureC *int    `json:"temperatureC,omitempty"`
	Reason       Reason  `json:"reason"`
}

func unknown(status Status, reason Reason) Report {
	return Report{Status: status, Current: Unknown, History: HistoryUnknown, Reason: reason}
}

const (
	commandError = 1 << iota
	openError
	readError
	healthFailure
	prefail
	pastThreshold
	loggedError
	selfTestError
)
const historyBits = pastThreshold | loggedError | selfTestError

// Normalize accepts only the normal smartctl JSON format (not flat JSON).
// Callers must also cap the read, detect truncation and bind the outcome
// and bytes to the same observation. No raw diagnostic escapes this function.
func Normalize(raw []byte, outcome Outcome) Report {
	code := outcome.ExitCode
	if len(raw) > MaxBytes {
		return unknown(Invalid, TooLarge)
	}
	if !outcome.Exited || code < 0 || code > 255 {
		return unknown(Unavailable, ProcessError)
	}
	if outcome.StandbyConfirmed && code != openError {
		return unknown(Invalid, Conflict)
	}
	if len(raw) == 0 {
		if outcome.StandbyConfirmed {
			return unknown(Standby, LowPower)
		}
		return unknown(Unavailable, CollectionError)
	}
	var d document
	if !decode(raw, &d) || d.Tool.Exit == nil {
		return unknown(Invalid, Malformed)
	}
	if int(*d.Tool.Exit) != code {
		return unknown(Invalid, Conflict)
	}
	if d.Format != [2]int{1, 0} || d.Tool.Version != [2]int{7, 4} {
		return unknown(Unsupported, UnsupportedFormat)
	}
	if code&(commandError|openError) != 0 {
		if outcome.StandbyConfirmed {
			if d.Health != nil || d.Log != nil || d.Temperature != nil {
				return unknown(Invalid, Conflict)
			}
			return unknown(Standby, LowPower)
		}
		return unknown(Unavailable, CollectionError)
	}
	if !d.directDevice() || d.Support.Available != nil && !*d.Support.Available || d.Support.Enabled != nil && !*d.Support.Enabled {
		return unknown(Unsupported, UnsupportedDevice)
	}
	ata := d.Device.Protocol == "ATA"
	if !ata && code&(prefail|historyBits) != 0 {
		return unknown(Unsupported, UnsupportedFormat)
	}
	if !d.consistent() {
		return unknown(Invalid, Conflict)
	}
	r := unknown(Incomplete, MissingHealth)
	if ata && code&historyBits != 0 {
		r.History = Recorded
	}
	if code&readError != 0 {
		r.Reason = CollectionError
	}
	// Bit 4 records a current prefail threshold independently of the
	// overall SMART result. Do not promote a partial read to a pass.
	failing := code&healthFailure != 0
	if ata && code&(healthFailure|prefail) != 0 {
		r.Current = Failed
	}
	if d.Device.Protocol == "NVMe" && (d.Health == nil || d.Health.NVMe == nil) {
		// 7.4 emits the raw warning byte alongside the overall verdict.
		return r
	}
	if d.Health != nil && d.Health.Passed != nil {
		if *d.Health.Passed == failing {
			return unknown(Invalid, Conflict)
		}
		if code&readError == 0 {
			r.Status, r.Reason = Available, Observed
		}
		if failing {
			r.Current = Failed
		} else if r.Status == Available && r.Current != Failed {
			r.Current = Passed
		}
	}
	if code&readError == 0 {
		r.TemperatureC = d.currentTemperature()
	}
	return r
}

type document struct {
	Format [2]int `json:"json_format_version"`
	Tool   struct {
		Version [2]int `json:"version"`
		Exit    *uint8 `json:"exit_status"`
	} `json:"smartctl"`
	Device struct {
		Protocol string `json:"protocol"`
		Type     string `json:"type"`
	} `json:"device"`
	Support struct {
		Available *bool `json:"available"`
		Enabled   *bool `json:"enabled"`
	} `json:"smart_support"`
	Health *struct {
		Passed *bool `json:"passed"`
		NVMe   *struct {
			Value       *uint8 `json:"value"`
			Spare       *bool  `json:"spare_below_threshold"`
			Temperature *bool  `json:"temperature_above_or_below_threshold"`
			Reliability *bool  `json:"reliability_degraded"`
			ReadOnly    *bool  `json:"media_read_only"`
			Backup      *bool  `json:"volatile_memory_backup_failed"`
			Persistent  *bool  `json:"persistent_memory_region_unreliable"`
			Other       *uint8 `json:"other"`
		} `json:"nvme"`
		SCSI *struct {
			ASC  *uint8 `json:"asc"`
			ASCQ *uint8 `json:"ascq"`
		} `json:"scsi"`
	} `json:"smart_status"`
	Log *struct {
		Warning     *uint8 `json:"critical_warning"`
		Temperature *int   `json:"temperature"`
	} `json:"nvme_smart_health_information_log"`
	Temperature *struct {
		Current *int `json:"current"`
	} `json:"temperature"`
}

func (d *document) directDevice() bool {
	switch d.Device.Protocol {
	case "ATA":
		return d.Device.Type == "ata"
	case "NVMe":
		return d.Device.Type == "nvme"
	case "SCSI":
		return d.Device.Type == "scsi"
	}
	return false
}

func (d *document) currentTemperature() *int {
	if d.Temperature != nil && d.Temperature.Current != nil {
		return d.Temperature.Current
	}
	if d.Log != nil {
		return d.Log.Temperature
	}
	return nil
}

func (d *document) consistent() bool {
	// Conservative display domain for whole Celsius samples. SCSI 255
	// denotes unavailable. These are encoding limits, never health thresholds.
	if t := d.currentTemperature(); t != nil && (*t < -128 || *t > 254 || d.Device.Protocol == "SCSI" && *t < 0) {
		return false
	}
	failed := *d.Tool.Exit&healthFailure != 0
	if d.Log != nil {
		if d.Device.Protocol != "NVMe" || d.Log.Warning == nil || (*d.Log.Warning != 0) != failed {
			return false
		}
		if t := d.Log.Temperature; t != nil && *t != *d.currentTemperature() {
			return false
		}
	}
	h := d.Health
	if h == nil {
		return true
	}
	if h.NVMe != nil {
		n := h.NVMe
		w := n.Value
		if d.Device.Protocol != "NVMe" || w == nil || (*w != 0) != failed || d.Log != nil && *w != *d.Log.Warning {
			return false
		}
		for bit, flag := range []*bool{n.Spare, n.Temperature, n.Reliability, n.ReadOnly, n.Backup, n.Persistent} {
			if flag != nil && *flag != (*w&(1<<bit) != 0) {
				return false
			}
		}
		if n.Other != nil && *n.Other != *w&0xc0 {
			return false
		}
	}
	// smartctl emits scsi.asc/ascq with a reported exception only.
	if h.SCSI != nil && (d.Device.Protocol != "SCSI" || !failed || h.SCSI.ASC == nil || h.SCSI.ASCQ == nil) {
		return false
	}
	return true
}

// smartctl emits additional vendor metadata. Validate the complete JSON
// (including ignored branches) before projecting only exact typed fields.
// This profile rejects nulls, case aliases and excessive nesting.
func decode(raw []byte, d *document) bool {
	dec := jsontext.NewDecoder(bytes.NewReader(raw))
	for {
		t, err := dec.ReadToken()
		if err == io.EOF {
			break
		}
		if err != nil || dec.StackDepth() > 32 || t.Kind() == 'n' {
			return false
		}
		if t.Kind() == '"' {
			kind, n := dec.StackIndex(dec.StackDepth())
			if kind == '{' && n%2 == 1 && strings.ToLower(t.String()) != t.String() {
				return false
			}
		}
	}
	return json.Unmarshal(raw, d) == nil
}
