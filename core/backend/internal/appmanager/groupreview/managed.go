package groupreview

import (
	"context"
	"errors"
	"maps"
	"time"

	"usecloudos/backend/internal/appmanager"
	"usecloudos/backend/internal/apppackage"
	g "usecloudos/backend/internal/manifest/groupcandidate"
)

// ManagedSpec is independent platform review input. A listed service needs
// one successful synthetic delivery before its stopped container can start.
// Omitted services cannot receive a credential.
type ManagedSpec struct {
	Requirements []g.DataRequirement
	Areas        []g.ServiceArea
	Retained     g.DataIdentity
	Revision     string
	Recipients   map[string]SecretPurpose
}

type managedStart struct {
	id         NetworkID
	clock      func() time.Time
	revision   string
	recipients map[string]SecretPurpose
	pending    string
	receipts   map[string]delivery
	stopped    bool
}

type delivery struct {
	session   SecretSession
	container string
	accepted  bool
}

// BeginManaged opens one serialized offline start. There is no route,
// execution adapter or fallback to the legacy single-target mapping.
func BeginManaged(m *appmanager.Manager, release apppackage.GroupEvidence, i g.Instance, spec ManagedSpec, clock func() time.Time) (*Lifecycle, error) {
	d, err := bindPlan(m, release, i, spec.Retained, func(c g.GroupCandidate) (g.DataPlan, error) {
		return c.PlanServiceData(i, spec.Requirements, spec.Areas)
	})
	if err != nil {
		return nil, err
	}
	if clock == nil || len(spec.Revision) != 64 || len(spec.Recipients) > len(d.images) {
		return nil, errors.New("invalid managed review")
	}
	for id, p := range spec.Recipients {
		if d.images[id] == "" || (p != DatabaseLogin && p != ServiceLogin) {
			return nil, errors.New("invalid managed recipient")
		}
	}
	l, err := begin(d, g.StartGroup)
	if err != nil {
		return nil, err
	}
	l.managed = &managedStart{id: NetworkID{new(byte)}, clock: clock, revision: spec.Revision, recipients: maps.Clone(spec.Recipients), receipts: map[string]delivery{}}
	return l, nil
}

// ManagedID correlates #218 isolation observations only. It cannot construct
// a PrivateProfile or enable TCP or HTTPS.
func (l *Lifecycle) ManagedID() NetworkID {
	if l == nil || l.managed == nil {
		return NetworkID{}
	}
	return l.managed.id
}

// StopManaged retires this start even through copies. The resulting stop
// review uses fresh evidence for the same retained areas, including after
// loss of grants. It never proposes removal or approves another start.
func (l *Lifecycle) StopManaged() (*Lifecycle, error) {
	if l == nil || l.managed == nil || l.managed.stopped {
		return nil, errors.New("no active managed review")
	}
	l.managed.stopped = true
	l.attempt.Abort()
	stop, err := begin(l.deployment, g.StopGroup)
	if err != nil {
		return nil, err
	}
	stop.managed = l.managed
	stop.containers = l.containers
	return stop, nil
}

func (m *managedStart) observe(ctx context.Context, sample NetworkSample) (NetworkObservation, time.Time, bool) {
	v, now, result := sampleNetwork(ctx, m.id, m.clock, sample)
	return v, now, result == OfflineMatch && v.Site == (g.LocalHTTPS{}) && v.Selection == (LANSelection{}) && v.CoreOrigin == "" && v.Inspection.Sample == nil
}
func (m *managedStart) fresh(now, expires time.Time) bool {
	end := m.clock()
	return !end.Before(now) && end.Before(expires)
}

func (m *managedStart) permits(step g.Step, container string) bool {
	if m.stopped || m.pending != "" && step != (g.Step{Action: "start", Service: m.pending}) {
		return false
	}
	if _, required := m.recipients[step.Service]; step.Action != "start" || !required {
		return true
	}
	m.pending = ""
	r := m.receipts[step.Service]
	if !r.accepted || r.container != container {
		return false
	}
	s := r.session.version.ref.state
	s.mu.Lock()
	defer s.mu.Unlock()
	return r.session.live()
}
