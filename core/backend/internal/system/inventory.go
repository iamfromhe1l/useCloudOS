package system

import (
	"context"
	"errors"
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
	Name        string  `json:"name"`
	Kind        string  `json:"kind"`
	Parent      string  `json:"parent,omitempty"`
	Model       string  `json:"model,omitempty"`
	Transport   string  `json:"transport,omitempty"`
	Size        *uint64 `json:"size_bytes,omitempty"`
	Removable   *bool   `json:"removable,omitempty"`
	Mount       string  `json:"mount"`
	SystemMount bool    `json:"system_mount,omitempty"`
	DataMount   bool    `json:"data_mount,omitempty"`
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
