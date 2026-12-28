package groupreview

import (
	"context"
	"encoding/hex"
	"fmt"
	"sync"

	g "usecloudos/backend/internal/manifest/groupcandidate"
)

// SecretPurpose is selected by platform review, never by a package.
type SecretPurpose uint8

const (
	DatabaseLogin SecretPurpose = iota + 1
	ServiceLogin
)

// SecretRef is the stable identity of one reviewed credential, local to
// this simulation. Copies share state. No handle contains secret material.
type SecretRef struct{ state *secretState }

// SecretVersion is an exact adapter key. Rotation replaces its identity.
// The nonzero-sized marker makes live generations distinct without counters.
type SecretVersion struct {
	ref        SecretRef
	generation *secretMarker
}
type secretMarker struct{ _ byte }

// SecretSession binds one explicit start to one exact version.
type SecretSession struct {
	version SecretVersion
	start   *secretMarker
}

type secretState struct {
	mu                 sync.Mutex
	purpose            SecretPurpose
	revision           string
	network            NetworkID
	instance           g.Instance
	retained           g.DataIdentity
	generation, active *secretMarker
	// Immutable recipient keys. Values track use within the current start.
	used map[string]bool
}

func (SecretRef) Format(s fmt.State, _ rune)     { fmt.Fprint(s, "[secret reference]") }
func (SecretVersion) Format(s fmt.State, _ rune) { fmt.Fprint(s, "[secret version]") }
func (SecretSession) Format(s fmt.State, _ rune) { fmt.Fprint(s, "[secret session]") }

// NewSecret defines a single immutable recipient set from the platform's
// independent review. Only services in the bound declaration are eligible.
// This produces no value, permission or executable runtime configuration.
func (l *Lifecycle) NewSecret(purpose SecretPurpose, revision string, recipients ...string) (SecretRef, SecretVersion, bool) {
	if len(revision) != 64 || (purpose != DatabaseLogin && purpose != ServiceLogin) {
		return SecretRef{}, SecretVersion{}, false
	}
	if _, err := hex.DecodeString(revision); err != nil {
		return SecretRef{}, SecretVersion{}, false
	}
	if l == nil || l.intent != g.StartGroup || !l.data.MatchesInstance(l.instance) ||
		len(recipients) == 0 || len(recipients) > len(l.images) {
		return SecretRef{}, SecretVersion{}, false
	}
	used := make(map[string]bool, len(recipients))
	for _, id := range recipients {
		if l.managed != nil && (l.managed.stopped || l.managed.revision != revision || l.managed.recipients[id] != purpose) {
			return SecretRef{}, SecretVersion{}, false
		}
		if _, duplicate := used[id]; duplicate || l.images[id] == "" {
			return SecretRef{}, SecretVersion{}, false
		}
		used[id] = false
	}
	s := &secretState{network: l.ManagedID(), purpose: purpose, revision: revision, instance: l.instance, retained: l.retained, generation: new(secretMarker), used: used}
	r := SecretRef{s}
	return r, SecretVersion{r, s.generation}, true
}

// current is checked under the shared lock. Revocation is terminal.
func (r SecretRef) current(v SecretVersion) bool {
	return v.ref == r && v.generation != nil && v.generation == r.state.generation
}

// Rotate retires the active session and old adapter key atomically.
func (r SecretRef) Rotate(v SecretVersion) (SecretVersion, bool) {
	s := r.state
	if s == nil {
		return SecretVersion{}, false
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if !r.current(v) {
		return SecretVersion{}, false
	}
	s.active = nil
	s.generation = new(secretMarker)
	return SecretVersion{r, s.generation}, true
}

func (r SecretRef) Revoke(v SecretVersion) bool {
	s := r.state
	if s == nil {
		return false
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if !r.current(v) {
		return false
	}
	s.active, s.generation = nil, nil
	return true
}

// Start opens a fresh delivery window. The owner must explicitly stop an
// old window before restarting, including when workloads are recreated.
func (r SecretRef) Start(v SecretVersion, current g.Instance) (SecretSession, bool) {
	s := r.state
	if s == nil {
		return SecretSession{}, false
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if !r.current(v) || current != s.instance || s.active != nil {
		return SecretSession{}, false
	}
	s.active = new(secretMarker)
	for id := range s.used {
		s.used[id] = false
	}
	return SecretSession{v, s.active}, true
}

func (w SecretSession) live() bool {
	r := w.version.ref
	return w.start != nil && w.start == r.state.active && r.current(w.version)
}

// Stop also works after loss of registry access. An old session cannot
// close a replacement. No retained data or adapter value is touched.
func (w SecretSession) Stop() bool {
	s := w.version.ref.state
	if s == nil {
		return false
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if !w.live() {
		return false
	}
	s.active = nil
	return true
}

// Deliver reviews the stopped member just before its synthetic start.
// The synchronous test adapter looks up only the exact version. It must
// not re-enter this reference or dispatch asynchronously. Consume even
// uncertain deliveries. Stop/rotation wait for an in-flight call to finish.
func (w SecretSession) Deliver(ctx context.Context, l *Lifecycle, view Inspection, purpose SecretPurpose, to g.Member, accept func(SecretVersion, g.Member) bool) bool {
	s := w.version.ref.state
	if s == nil || l == nil || l.intent != g.StartGroup || accept == nil || ctx == nil {
		return false
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	used, declared := s.used[to.Service]
	if !w.live() || purpose != s.purpose || !declared || used || to.Instance != s.instance || l.instance != s.instance || l.retained != s.retained {
		return false
	}
	if s.network != l.ManagedID() {
		return false
	}
	live := l.snapshot(ctx, &view, true)
	if live == nil || l.order.Next(g.StartGroup, live) != (g.Step{Action: "start", Service: to.Service}) || ctx.Err() != nil {
		return false
	}
	if l.managed != nil {
		// Preview confirmation without spending the real attempt or its wait budget.
		probe := *l.attempt
		if _, seen := l.managed.receipts[to.Service]; seen || l.managed.pending != "" || probe.Advance(live) != (g.Step{Action: "start", Service: to.Service}) {
			return false
		}
	}
	// Managed snapshot already checked the exact review revision from the
	// same List as grants and data. Keep the legacy independent lookup.
	if l.managed == nil {
		row, err := l.manager.Repository.Get(ctx, s.instance.App)
		if err != nil || row.Manifest.Metadata.ID != s.instance.App || row.UpdatedAt.IsZero() || row.Snapshot() != s.revision || ctx.Err() != nil {
			return false
		}
		s.used[to.Service] = true
		return accept(w.version, to)
	}
	s.used[to.Service] = true
	// An uncertain acknowledgement cannot be replayed with a new reference.
	l.rememberContainers(view)
	l.managed.pending = to.Service
	receipt := delivery{session: w, container: view.Members[to].ContainerID}
	l.managed.receipts[to.Service] = receipt
	receipt.accepted = accept(w.version, to)
	l.managed.receipts[to.Service] = receipt
	return receipt.accepted
}
