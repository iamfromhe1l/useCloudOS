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

var kernelName = regexp.MustCompile(`^[a-zA-Z0-9][a-zA-Z0-9_.+-]{0,62}$`)

func ValidDeviceName(name string) bool { return kernelName.MatchString(name) }

type DeviceHealth struct {
	Status     string     `json:"status"`
	ObservedAt *time.Time `json:"observed_at,omitempty"`
}

// Kernel-local correlation only. Never serialize an observation or accept
// an identity supplied by an API caller.
type DiskIdentity struct {
	Name, Number string
	Sequence     uint64
}
type HealthObservation struct {
	Identity   DiskIdentity
	ObservedAt time.Time
	Status     string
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
