package groupreview

import (
	"context"
	"fmt"
	"maps"
	"reflect"
	"slices"
	"time"

	g "usecloudos/backend/internal/manifest/groupcandidate"
	"usecloudos/backend/internal/registry"
)

// Synthetic only. Start is a fresh opaque marker per simulated container.
// The authority must rotate Generation on any change to consent, selection,
// layout or policy, even if the old values are subsequently restored.
type SyncthingGUIScope struct {
	Selection           SyncthingSelection
	Start               NetworkID
	LAN                 LANSelection
	Session, Generation [16]byte
	Since, Deadline     time.Time
}

func (SyncthingGUIScope) Format(s fmt.State, _ rune)   { fmt.Fprint(s, "[syncthing gui scope]") }
func (SyncthingGUIScope) MarshalJSON() ([]byte, error) { return []byte("{}"), nil }

// No production adapter. Each read must bind a current admin session and
// explicit consent to the exact approved layout, including revocation state.
// Return fresh registry rows from the same read, including current status.
// Deadline is the earliest expiry across these independently checked facts.
type SyncthingGUIAuthority interface {
	SyncAuthority
	CurrentGUI(context.Context) (scope SyncthingGUIScope, layout SyncthingLayoutSample, rows []registry.Application, admin bool, consent bool)
}

type SyncthingGUIObservation struct {
	LANConnection                                                        g.DirectTLS
	Scope                                                                SyncthingGUIScope
	Observed, Deadline                                                   time.Time
	PrivateServiceOnly, HostNetworkDisabled, PublicRoutesDisabled        bool
	PeersDisabled, DiscoveryDisabled, RelayDisabled, NATDisabled         bool
	LANTLSVerified, UpstreamTLSVerified                                  bool
	EnrolledBeforeSetup, OrdinaryLoginVerified, NoSSO, CredentialFreeURL bool
}

func (SyncthingGUIObservation) Format(s fmt.State, _ rune) {
	fmt.Fprint(s, "[syncthing gui observation]")
}
func (SyncthingGUIObservation) MarshalJSON() ([]byte, error) { return []byte("{}"), nil }

// Snapshot omits status and revocation. A known revocation vetoes even
// synthetic review. Its absence provides no publisher trust evidence.
func (p SyncthingPlan) guiRunning(rows []registry.Application) bool {
	i := p.selection.Instance
	found := false
	for _, r := range rows {
		if r.Manifest.Metadata.ID != i.App {
			continue
		}
		if found || r.PublisherRevoked || r.Status != "running" || r.Manifest.Metadata.Version != i.Version ||
			r.Digest != i.Digest || r.UpdatedAt.IsZero() || r.Snapshot() != p.selection.Revision || !r.Has("storage.app-data") {
			return false
		}
		found = true
	}
	return found
}

// The two boundary snapshots also need placement checks. Intermediate
// samples go through ReviewImageLayout, which checks placement itself.
func (p SyncthingPlan) guiRegistryBoundary(roots g.DataRoots, rows []registry.Application) bool {
	placement, err := p.data.CheckPlacement(roots, rows)
	return err == nil && p.retained.CheckContinuity(placement) == nil && p.guiRunning(rows)
}

// Detach mutable registry fields before any further authority calls. A
// shallow copy would let a reused observation buffer change the baseline.
// JSON would omit the private paths needed for comparison.
func guiRegistrySnapshot(rows []registry.Application) []registry.Application {
	out := slices.Clone(rows)
	for i := range out {
		r := &out[i]
		r.Grants = slices.Clone(r.Grants)
		r.EffectivePermissions = slices.Clone(r.EffectivePermissions)
		m := &r.Manifest
		m.Permissions = slices.Clone(m.Permissions)
		m.Runtime.Command = slices.Clone(m.Runtime.Command)
		if m.Runtime.Config != nil {
			c := *m.Runtime.Config
			c.Env = maps.Clone(c.Env)
			m.Runtime.Config = &c
		}
		if m.Frontend != nil {
			f := *m.Frontend
			f.Styles = slices.Clone(f.Styles)
			m.Frontend = &f
		}
		if m.Backend != nil {
			b := *m.Backend
			b.Routes = slices.Clone(b.Routes)
			m.Backend = &b
		}
	}
	return out
}

// ReviewGUI compares semantic fixture evidence only. No health, URL, secret,
// route, request or credential input. No stored positive or admission change.
func (p SyncthingPlan) ReviewGUI(ctx context.Context, roots g.DataRoots, rows []registry.Application, clock func() time.Time, observe func(context.Context) SyncthingGUIObservation) ReviewState {
	a, ok := p.authority.(SyncthingGUIAuthority)
	if !ok || clock == nil || observe == nil || !p.guiRegistryBoundary(roots, rows) || !p.current(ctx) {
		return ReviewBlocked
	}
	s, l, live, admin, consent := a.CurrentGUI(ctx)
	target := g.LocalRoute{Frontend: g.Member{Instance: p.selection.Instance, Service: "syncthing"}, Port: 8384}
	if !admin || !consent || s.Selection != p.selection || s.Start == (NetworkID{}) ||
		s.Session == ([16]byte{}) || s.Generation == ([16]byte{}) || s.Since.IsZero() ||
		s.LAN.Revision != p.selection.Revision || s.LAN.Target != target || g.CheckLANHost(s.LAN.LAN, s.LAN.Listener) != nil {
		return ReviewBlocked
	}
	valid := func(sample SyncthingLayoutSample, current []registry.Application) bool {
		return p.guiRunning(current) && sample.Observation.State.Execution == g.ExecutionRunning &&
			p.ReviewImageLayout(ctx, g.StartGroup, roots, current, []SyncthingLayoutSample{sample})
	}
	if len(l.Volumes) != 2 || len(l.Folders) != 1 || len(l.Observation.Attached) != 2 || len(l.Observation.Retained) != 2 {
		return ReviewBlocked
	}
	l.Volumes = slices.Clone(l.Volumes)
	l.Folders = slices.Clone(l.Folders)
	l.Observation.Attached = slices.Clone(l.Observation.Attached)
	l.Observation.Retained = slices.Clone(l.Observation.Retained)
	baseline := guiRegistrySnapshot(live)
	network, err := p.candidate.PlanManagedIngress(p.selection.Instance, p.data)
	if err != nil || !valid(l, baseline) {
		return ReviewBlocked
	}
	start := clock()
	if start.Before(s.Since) || !start.Before(s.Deadline) {
		return ReviewBlocked
	}
	x := observe(ctx)
	c := x.LANConnection
	if !c.HandshakeComplete || c.Local.Port() != 443 || c.Local.Addr() != s.LAN.Listener || c.Peer == s.LAN.Listener ||
		g.CheckLANHost(s.LAN.LAN, c.Peer) != nil || c.SNI != network.Hostname() || (c.Host != c.SNI && c.Host != c.SNI+":443") {
		return ReviewBlocked
	}
	if x.Scope != s || x.Observed.Before(start) || !x.PrivateServiceOnly || !x.HostNetworkDisabled || !x.PublicRoutesDisabled ||
		!x.PeersDisabled || !x.DiscoveryDisabled || !x.RelayDisabled || !x.NATDisabled ||
		!x.LANTLSVerified || !x.UpstreamTLSVerified || !x.EnrolledBeforeSetup ||
		!x.OrdinaryLoginVerified || !x.NoSSO || !x.CredentialFreeURL || ctx.Err() != nil {
		return ReviewBlocked
	}
	after, last, live, admin, consent := a.CurrentGUI(ctx)
	if !admin || !consent || after != s || !reflect.DeepEqual(l, last) || !reflect.DeepEqual(baseline, live) || !valid(last, live) {
		return ReviewBlocked
	}
	// Layout review calls SyncAuthority. Recheck the combined generation after
	// those potentially blocking reads before the final clock comparison.
	final, current, live, admin, consent := a.CurrentGUI(ctx)
	if !p.guiRegistryBoundary(roots, live) || !reflect.DeepEqual(baseline, live) {
		return ReviewBlocked
	}
	now := clock()
	if !admin || !consent || final != s || !reflect.DeepEqual(l, current) || ctx.Err() != nil || now.Before(x.Observed) || !now.Before(s.Deadline) || !now.Before(x.Deadline) {
		return ReviewBlocked
	}
	return ReviewExchangeMatch
}
