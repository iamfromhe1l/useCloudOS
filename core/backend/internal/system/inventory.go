package system

import (
	"context"
	"errors"
	"regexp"
	"time"
)

type Inventory struct {
	Backing           map[string][]string `json:"backing,omitempty"`
	RootMountRelation RootMountRelation   `json:"root_mount_relation,omitempty"`
	Devices           []BlockDevice       `json:"devices"`
	Partial           bool                `json:"partial"`
	Truncated         bool                `json:"truncated"`
}

// Numbers identify mounts only inside a single observation. No stable identifier
// or mount path crosses the API boundary.
type BlockDevice struct {
	Health      *DeviceHealth `json:"health,omitempty"`
	Name        string        `json:"name"`
	Kind        string        `json:"kind"`
	Parent      string        `json:"parent,omitempty"`
	Model       string        `json:"model,omitempty"`
	Transport   string        `json:"transport,omitempty"`
	Size        *uint64       `json:"size_bytes,omitempty"`
	Removable   *bool         `json:"removable,omitempty"`
	Mount       string        `json:"mount"`
	SystemMount bool          `json:"system_mount,omitempty"`
	DataMount   bool          `json:"data_mount,omitempty"`
}

type InventoryReader interface {
	Inventory(context.Context) (Inventory, error)
}

func (s *Service) Inventory(ctx context.Context) (Inventory, error) {
	reader, ok := s.provider.(InventoryReader)
	if !ok {
		return Inventory{}, errors.New("inventory unavailable")
	}
	return reader.Inventory(ctx)
}

const maxDevices = 128

// UniqueDeviceNames bounds the entire inventory, including rows without
// health evidence, before a selected observation can be returned.
func (inv Inventory) UniqueDeviceNames() bool {
	if len(inv.Devices) > maxDevices {
		return false
	}
	seen := make(map[string]bool, len(inv.Devices))
	for _, d := range inv.Devices {
		if !ValidDeviceName(d.Name) || seen[d.Name] {
			return false
		}
		seen[d.Name] = true
	}
	return true
}

var kernelName = regexp.MustCompile(`^[a-zA-Z0-9][a-zA-Z0-9_.+-]{0,62}$`)

func ValidDeviceName(name string) bool { return kernelName.MatchString(name) }

type DeviceHealth struct {
	confirmedFailure bool
	CurrentVerdict   string     `json:"current_verdict,omitempty"`
	HistoryWarning   *bool      `json:"history_warning,omitempty"`
	TemperatureC     *int       `json:"temperature_c,omitempty"`
	Status           string     `json:"status"`
	ObservedAt       *time.Time `json:"observed_at,omitempty"`
}

// Kernel-local correlation only. Never serialize an observation or accept
// an identity supplied by an API caller.
type DiskIdentity struct {
	Name, Number string
	Sequence     uint64
}
type HealthObservation struct {
	confirmedFailure bool
	Identity         DiskIdentity
	HistoryWarning   *bool
	TemperatureC     *int
	ObservedAt       time.Time
	Status           string
}

// HealthCollector must independently identify its target and return only a
// sanitized parser verdict. No command adapter is configured in production.
type HealthCollector interface {
	ReadHealth(context.Context, DiskIdentity) (HealthObservation, error)
}
type HealthInventoryReader interface {
	HealthInventory(context.Context, string) (Inventory, error)
}

func (s *Service) HealthInventory(ctx context.Context, name string) (Inventory, error) {
	reader, ok := s.provider.(HealthInventoryReader)
	if !ok || !ValidDeviceName(name) || ctx.Err() != nil || !s.checkingHealth.CompareAndSwap(false, true) {
		return Inventory{}, errUnavailable
	}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	type result struct {
		inv Inventory
		err error
	}
	done := make(chan result, 1)
	go func() {
		inv, err := reader.HealthInventory(ctx, name)
		// A cancelled waiter must never release a still-running worker's slot.
		s.checkingHealth.Store(false)
		done <- result{inv, err}
	}()
	select {
	case <-ctx.Done():
		return Inventory{}, errUnavailable
	case r := <-done:
		if ctx.Err() != nil || r.err != nil {
			return Inventory{}, errUnavailable
		}
		return r.inv, nil
	}
}

// ForResponse applies the same freshness rule at collection and after the
// final session check. With a complete inventory, a fresh incomplete report
// may carry only a confirmed failure.
// Absence of history evidence or temperature never implies false or zero.
func (h DeviceHealth) ForResponse(start, end time.Time, partial bool) DeviceHealth {
	unknown := DeviceHealth{Status: "unknown"}
	if partial {
		if h.Status == "unknown" {
			return unknown
		}
		return DeviceHealth{Status: "partial"}
	}
	switch h.Status {
	case "partial":
		// An incomplete SMART capture is distinct from an incomplete inventory.
		// The latter returned above, before any verdict could be propagated.
		if !h.confirmedFailure || h.CurrentVerdict != "failed" {
			return DeviceHealth{Status: "partial"}
		}
	case "denied", "unsupported", "unavailable", "timeout", "stale":
		return DeviceHealth{Status: h.Status}
	case "passed", "failed":
		if h.CurrentVerdict != h.Status {
			return unknown
		}
	case "standby":
		if h.CurrentVerdict != "" {
			return unknown
		}
	default:
		return unknown
	}
	at := h.ObservedAt
	if at == nil || at.IsZero() || at.After(end) || end.Before(start) {
		return unknown
	}
	if at.Before(start) || end.Sub(*at) > 3*time.Second {
		return DeviceHealth{Status: "stale"}
	}
	utc := at.UTC()
	out := DeviceHealth{confirmedFailure: h.confirmedFailure, Status: h.Status, ObservedAt: &utc, CurrentVerdict: h.CurrentVerdict}
	if h.Status == "standby" || h.Status == "partial" {
		return out
	}
	if h.HistoryWarning != nil && *h.HistoryWarning {
		v := true
		out.HistoryWarning = &v
	}
	// Only the common wire range is known here. Protocol-specific
	// restrictions (including nonnegative SCSI readings) belong to the parser.
	if h.TemperatureC != nil && *h.TemperatureC >= -128 && *h.TemperatureC <= 254 {
		v := *h.TemperatureC
		out.TemperatureC = &v
	}
	return out
}
