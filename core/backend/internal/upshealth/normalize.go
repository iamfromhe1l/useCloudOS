// Package upshealth projects a single NUT upsc variable listing into
// observations. It never runs upsc, selects a UPS or issues commands.
//
// See Network UPS Tools docs/man/upsc.txt, docs/nut-names.txt and
// docs/new-drivers.txt (UPS status flags) in the upstream NUT repository.
package upshealth

import (
	"bytes"
	"regexp"
	"strconv"
	"strings"
	"unicode/utf8"
)

const (
	MaxBytes     = 64 << 10
	MaxLines     = 512
	MaxLineBytes = 1024
	MaxTokens    = 32
	// Conservative display bound for this profile, not a NUT hardware limit.
	MaxRuntimeSeconds = 31 * 24 * 60 * 60
)

// Outcome is supplied independently of stdout. Success requires a complete,
// current, successful capture from one source. The zero value is not success.
type Outcome string

const (
	Success     Outcome = "success"
	Partial     Outcome = "partial"
	Stale       Outcome = "stale"
	Timeout     Outcome = "timeout"
	Unavailable Outcome = "unavailable"
	Unsupported Outcome = "unsupported"
)

type Status string

const (
	StatusAvailable   Status = "available"
	StatusIncomplete  Status = "incomplete"
	StatusWaiting     Status = "waiting"
	StatusInvalid     Status = "invalid"
	StatusStale       Status = "stale"
	StatusTimeout     Status = "timeout"
	StatusUnsupported Status = "unsupported"
	StatusUnavailable Status = "unavailable"
)

type Current string

const (
	Online    Current = "online"
	OnBattery Current = "on_battery"
	Unknown   Current = "unknown"
)

type Reason string

const (
	Observed       Reason = "observed"
	SourceError    Reason = "source_error"
	PartialCapture Reason = "partial_capture"
	MissingStatus  Reason = "missing_status"
	MissingInput   Reason = "missing_input"
	Initializing   Reason = "initializing"
	UnknownFlag    Reason = "unknown_flag"
	Conflict       Reason = "conflict"
	Malformed      Reason = "malformed"
	InvalidMetric  Reason = "invalid_metric"
	LimitExceeded  Reason = "limit_exceeded"
)

type Advisory string

const (
	ForcedShutdown Advisory = "forced_shutdown"
	OutputOff      Advisory = "output_off"
	Alarm          Advisory = "alarm"
	Overload       Advisory = "overload"
	Bypass         Advisory = "bypass"
	LowBattery     Advisory = "low_battery"
	ReplaceBattery Advisory = "replace_battery"
	HighBattery    Advisory = "high_battery"
	Calibration    Advisory = "calibration"
	Discharging    Advisory = "discharging"
	Charging       Advisory = "charging"
	Trim           Advisory = "trim"
	Boost          Advisory = "boost"
)

// Order defines display precedence only. Independent flags survive conflicts.
var order = [...]struct {
	token    string
	advisory Advisory
}{
	{"FSD", ForcedShutdown}, {"OFF", OutputOff}, {"ALARM", Alarm}, {"OVER", Overload},
	{"BYPASS", Bypass}, {"LB", LowBattery}, {"RB", ReplaceBattery}, {"HB", HighBattery},
	{"CAL", Calibration}, {"DISCHRG", Discharging}, {"CHRG", Charging}, {"TRIM", Trim}, {"BOOST", Boost},
}

// Status describes evidence quality. Current describes ONLY the input line:
// even Online can coexist with OutputOff or Bypass. Show advisories alongside
// the input, never infer protection, output availability or a shutdown action.
// Nil metrics are unknown. A runtime estimate is not a guarantee.
type Report struct {
	Status                  Status     `json:"status"`
	Current                 Current    `json:"current"`
	Advisories              []Advisory `json:"advisories"`
	ChargePercent           *float64   `json:"chargePercent,omitempty"`
	EstimatedRuntimeSeconds *int       `json:"estimatedRuntimeSeconds,omitempty"`
	Reason                  Reason     `json:"reason"`
}

func unknown(status Status, reason Reason) Report {
	return Report{Status: status, Current: Unknown, Reason: reason, Advisories: []Advisory{}}
}

// Normalize accepts plain stdout only (not stderr, JSON or a single-variable
// query). Bound the capture before allocation and signal stale, truncated,
// failed or timed-out reads out of band. Never infer freshness from text.
func Normalize(stdout []byte, outcome Outcome) Report {
	switch outcome {
	case Stale:
		return unknown(StatusStale, SourceError)
	case Timeout:
		return unknown(StatusTimeout, SourceError)
	case Unsupported:
		return unknown(StatusUnsupported, SourceError)
	case Partial:
		return unknown(StatusIncomplete, PartialCapture)
	case Success:
	default:
		return unknown(StatusUnavailable, SourceError)
	}
	if len(stdout) > MaxBytes {
		return unknown(StatusInvalid, LimitExceeded)
	}
	if len(stdout) == 0 {
		return unknown(StatusIncomplete, MissingStatus)
	}
	if stdout[len(stdout)-1] != '\n' {
		return unknown(StatusIncomplete, PartialCapture)
	}
	vars, reason := parse(stdout)
	if reason != "" {
		return unknown(StatusInvalid, reason)
	}
	return vars.review()
}

type variables struct {
	flags     map[string]bool
	alarm     bool
	charger   string
	charge    *float64
	runtime   *int
	badMetric bool
}

var (
	keyPattern     = regexp.MustCompile(`^[a-z][a-z0-9_-]*(\.[a-z0-9_-]+)+$`)
	percentPattern = regexp.MustCompile(`^[0-9]{1,3}(\.[0-9]{1,6})?$`)
	secondsPattern = regexp.MustCompile(`^[0-9]{1,10}$`)
)

func parse(raw []byte) (variables, Reason) {
	var v variables
	seen := make(map[string]bool)
	for len(raw) > 0 {
		line, rest, _ := bytes.Cut(raw, []byte{'\n'})
		raw = rest
		line = bytes.TrimSuffix(line, []byte{'\r'})
		if len(seen) >= MaxLines || len(line) > MaxLineBytes {
			return v, LimitExceeded
		}
		if !utf8.Valid(line) || bytes.IndexFunc(line, func(r rune) bool { return r < 32 || r == 127 }) >= 0 {
			return v, Malformed
		}
		key, value, ok := strings.Cut(string(line), ": ")
		if !ok || len(key) > 96 || !keyPattern.MatchString(key) || seen[key] {
			return v, Malformed
		}
		seen[key] = true
		switch key {
		case "ups.status":
			v.flags = make(map[string]bool)
			for _, token := range strings.Split(value, " ") {
				if token == "" {
					continue
				}
				if len(v.flags) >= MaxTokens || len(token) > 64 {
					return v, LimitExceeded
				}
				if v.flags[token] {
					return v, Malformed
				}
				v.flags[token] = true
			}
		case "ups.alarm":
			v.alarm = strings.TrimSpace(value) != ""
		case "battery.charger.status":
			if value == "" {
				return v, Malformed
			}
			v.charger = value
		case "battery.charge":
			if !percentPattern.MatchString(value) {
				v.badMetric = true
				continue
			}
			n, err := strconv.ParseFloat(value, 64)
			if err != nil || n > 100 {
				v.badMetric = true
				continue
			}
			v.charge = &n
		case "battery.runtime":
			if !secondsPattern.MatchString(value) {
				v.badMetric = true
				continue
			}
			n, err := strconv.Atoi(value)
			if err != nil || n > MaxRuntimeSeconds {
				v.badMetric = true
				continue
			}
			v.runtime = &n
		}
	}
	return v, ""
}

func (v variables) review() Report {
	f := v.flags
	if f == nil {
		f = make(map[string]bool)
	}
	missing := len(f) == 0
	wait := f["WAIT"]
	mixedWait := wait && len(f) > 1
	if v.alarm {
		f["ALARM"] = true
	}
	unfamiliar := false
	switch v.charger {
	case "charging":
		f["CHRG"] = true
	case "discharging":
		f["DISCHRG"] = true
	case "floating", "resting", "":
	default:
		unfamiliar = true
	}
	// OL and OB describe only input. In particular OL DISCHRG can be
	// valid. Suppress mutually exclusive assertions, retaining e.g. RB
	// when the battery flags LB and HB disagree.
	conflict := mixedWait || f["OL"] && f["OB"]
	for _, pair := range [][2]string{{"LB", "HB"}, {"TRIM", "BOOST"}, {"CHRG", "DISCHRG"}} {
		if f[pair[0]] && f[pair[1]] {
			conflict = true
			delete(f, pair[0])
			delete(f, pair[1])
		}
	}
	if (v.charger == "floating" || v.charger == "resting") && (f["CHRG"] || f["DISCHRG"]) {
		conflict = true
		delete(f, "CHRG")
		delete(f, "DISCHRG")
	}
	r := unknown(StatusIncomplete, MissingInput)
	for _, flag := range order {
		if f[flag.token] {
			r.Advisories = append(r.Advisories, flag.advisory)
		}
	}
	// Preserve recognized warnings even when a future token or an invalid
	// measurement prevents a reliable input verdict.
	if conflict {
		r.Status, r.Reason = StatusInvalid, Conflict
		return r
	}
	if v.badMetric {
		r.Status, r.Reason = StatusInvalid, InvalidMetric
		return r
	}
	if missing {
		r.Reason = MissingStatus
		return r
	}
	if wait {
		r.Status, r.Reason = StatusWaiting, Initializing
		return r
	}
	known := len(r.Advisories)
	if f["OL"] || f["OB"] {
		known++
	}
	if unfamiliar || len(f) != known {
		r.Reason = UnknownFlag
		return r
	}
	if f["OL"] || f["OB"] {
		r.Status, r.Reason = StatusAvailable, Observed
		r.ChargePercent, r.EstimatedRuntimeSeconds = v.charge, v.runtime
		if f["OL"] {
			r.Current = Online
		} else {
			r.Current = OnBattery
		}
	}
	return r
}
