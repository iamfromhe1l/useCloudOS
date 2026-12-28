package groupcandidate

import (
	"cmp"
	"errors"
	"slices"

	"usecloudos/backend/internal/registry"
)

// DataRequirement is reviewed platform input, never YAML. A role names one
// area per service. Neither a cache nor an original implies a backup.
type DataRequirement struct {
	Service string
	Role    DataRole
	Target  string
	Access  DataAccess
}

type DataRole string
type DataAccess string

const (
	Config    DataRole   = "config"
	Data      DataRole   = "data"
	Cache     DataRole   = "cache"
	Media     DataRole   = "media"
	ReadOnly  DataAccess = "ro"
	ReadWrite DataAccess = "rw"
)

// Keep the snapshot comparable for DataIdentity.CheckContinuity. The group
// contract admits eight services, each with at most four distinct roles.
type dataLayout [8 * 4]DataRequirement

func (r DataRequirement) valid() bool {
	switch r.Role {
	case Config:
		return r.Access == ReadWrite && r.Target == "/config"
	case Cache:
		return r.Access == ReadWrite && r.Target == "/cache"
	case Data:
		return r.Access == ReadWrite && slices.Contains([]string{"/data", "/app/data", "/var/lib/app", "/var/lib/postgresql/data"}, r.Target)
	case Media:
		return r.Access == ReadOnly && (r.Target == "/media" || r.Target == "/data/media")
	}
	return false
}

// PlanServiceData binds the same planner to a current installation. The
// caller owns signed evidence, generation assignment and live authorization.
func (c GroupCandidate) PlanServiceData(i Instance, requirements []DataRequirement, inventory []ServiceArea) (DataPlan, error) {
	p, err := c.planData(requirements)
	if err != nil {
		return DataPlan{}, err
	}
	if !p.MatchesInstance(i) {
		return DataPlan{}, errors.New("invalid data instance")
	}
	if len(inventory) != len(requirements) {
		return DataPlan{}, errors.New("incomplete area inventory")
	}
	for _, area := range inventory {
		if area.App != i.App || area.Generation != i.Generation || area.Source == (AreaID{}) || slices.Contains(p.sources[:], area.Source) {
			return DataPlan{}, errors.New("invalid or aliased area source")
		}
		j := slices.IndexFunc(p.layout[:len(requirements)], func(r DataRequirement) bool { return r.Service == area.Service && r.Role == area.Role })
		if j < 0 || p.sources[j] != (AreaID{}) {
			return DataPlan{}, errors.New("ambiguous data owner")
		}
		p.sources[j] = area.Source
	}
	p.instance = i
	return p, nil
}

func (c GroupCandidate) planData(requirements []DataRequirement) (DataPlan, error) {
	order, err := c.Plan()
	if err != nil {
		return DataPlan{}, err
	}
	p := DataPlan{app: c.Metadata.ID, version: c.Metadata.Version}
	if len(requirements) == 0 || len(requirements) > len(p.layout) {
		return DataPlan{}, errors.New("invalid area count")
	}
	copy(p.services[:], order.Start)
	n := copy(p.layout[:], requirements)
	layout := p.layout[:n]
	slices.SortFunc(layout, func(a, b DataRequirement) int {
		if d := cmp.Compare(a.Service, b.Service); d != 0 {
			return d
		}
		return cmp.Compare(a.Role, b.Role)
	})
	assigned := map[string]bool{}
	for j, r := range layout {
		if !r.valid() {
			return DataPlan{}, errors.New("unsupported role, access or target")
		}
		for _, prev := range layout[:j] {
			if prev.Service == r.Service && (prev.Role == r.Role || overlaps(prev.Target, r.Target)) {
				return DataPlan{}, errors.New("duplicate role or overlapping target")
			}
		}
		assigned[r.Service] = true
	}
	for _, s := range c.Runtime.Group.Services {
		if s.PersistentData != assigned[s.ID] {
			return DataPlan{}, errors.New("persistent service and data role mismatch")
		}
		delete(assigned, s.ID)
	}
	if len(assigned) != 0 {
		return DataPlan{}, errors.New("missing data owner")
	}
	return p, nil
}

// AreaID is an opaque, platform-assigned identifier, never a path or grant.
type AreaID [16]byte

// ServiceArea is the platform's independent assignment, not package input.
// The owner must allocate exclusive IDs and never recycle them across installs.
type ServiceArea struct {
	App        string
	Generation [16]byte
	Service    string
	Role       DataRole
	Source     AreaID
}

type DataVolume struct {
	Source AreaID
	Target string
	Access DataAccess
	Role   DataRole
}

// Volumes returns a detached, deterministic view. An empty (non-nil) slice
// means a known stateless service. A nil slice means no matching member.
func (p DataPlan) Volumes(m Member) []DataVolume {
	if p.instance == (Instance{}) || m.Instance != p.instance || m.Service == "" || !slices.Contains(p.services[:], m.Service) {
		return nil
	}
	out := []DataVolume{}
	for j, r := range p.layout {
		if r.Service == m.Service {
			out = append(out, DataVolume{p.sources[j], r.Target, r.Access, r.Role})
		}
	}
	return out
}

// DataObservation separates retained areas from container attachment.
// The platform must independently confirm exclusive, alias-free backing
// across apps and services, including for detached areas. Zero is unknown.
type DataObservation struct {
	Revision          string // registry.Application.Snapshot at observation, never a grant
	State             ServiceObservation
	IsolationVerified bool
	Retained          []AreaID
	Attached          []DataVolume
}

// CheckServiceData compares one complete snapshot before a lifecycle step.
// Only shutdown intents may compare retained data after grant revocation.
// A match is not permission to act. Nothing is mounted or removed.
func (p DataPlan) CheckServiceData(intent Intent, roots DataRoots, rows []registry.Application, retained DataIdentity, observed map[Member]DataObservation) error {
	if p.instance == (Instance{}) || (intent != StartGroup && intent != StopGroup && intent != RemoveGroup) {
		return errors.New("invalid service data review")
	}
	current, err := p.checkPlacement(roots, rows, intent != StartGroup)
	if err != nil {
		return err
	}
	if err := retained.CheckContinuity(current); err != nil {
		return err
	}
	// Placement already proved uniqueness of the current row. Revision
	// freshness is a separate constraint, never part of durable ownership.
	var revision string
	for _, row := range rows {
		if row.Manifest.Metadata.ID == p.app && !row.UpdatedAt.IsZero() {
			revision = row.Snapshot()
		}
	}
	if revision == "" {
		return errors.New("unknown registry revision")
	}
	count := 0
	for _, id := range p.services {
		if id == "" {
			break
		}
		count++
		member := Member{p.instance, id}
		if observed[member].Revision != revision || !matchesAreas(p.Volumes(member), observed[member]) {
			return errors.New("unconfirmed service data")
		}
	}
	if len(observed) != count {
		return errors.New("unexpected service data")
	}
	return nil
}

func matchesAreas(want []DataVolume, o DataObservation) bool {
	if !o.IsolationVerified || o.State.state() == "unknown" || o.Retained == nil || o.Attached == nil || len(o.Retained) != len(want) {
		return false
	}
	for _, v := range want {
		if !slices.Contains(o.Retained, v.Source) {
			return false
		}
	}
	if o.State.Execution == ExecutionAbsent {
		return len(o.Attached) == 0
	}
	if len(o.Attached) != len(want) {
		return false
	}
	for _, v := range want {
		if !slices.Contains(o.Attached, v) {
			return false
		}
	}
	return true
}

// CheckDisjoint compares retained managed assignments across two applications.
// A platform owner must also rule out physical aliases before it can report
// IsolationVerified. Distinct identifiers alone cannot establish isolation.
func (d DataIdentity) CheckDisjoint(peer DataIdentity) error {
	if d.generation == ([16]byte{}) || peer.generation == ([16]byte{}) || overlaps(d.root, peer.root) {
		return errors.New("missing or overlapping managed placement")
	}
	for _, id := range d.sources {
		if id != (AreaID{}) && slices.Contains(peer.sources[:], id) {
			return errors.New("shared service area")
		}
	}
	return nil
}
