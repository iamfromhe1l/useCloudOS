package groupreview

import (
	"context"

	g "usecloudos/backend/internal/manifest/groupcandidate"
)

// ManagedIngress deliberately exposes no generic TCP or root probe API.
// Copies share the same revocation state and the managed start's lifetime.
type ManagedIngress struct{ profile PrivateProfile }

// FinishManagedIngress replaces ONLY the terminal Advance(done) for an
// explicit owner selection. Supply a fresh private-only lifecycle sample.
// As with Advance, discard the attempt on failure. A second call cannot
// reopen a revoked selection on the same start.
func (l *Lifecycle) FinishManagedIngress(ctx context.Context, consent LANSelection, sample NetworkSample) (ManagedIngress, bool) {
	if l == nil || l.managed == nil || l.intent != g.StartGroup || l.managed.stopped || sample == nil || consent == (LANSelection{}) {
		return ManagedIngress{}, false
	}
	network, err := l.candidate.PlanManagedIngress(l.instance, l.data)
	if err != nil {
		return ManagedIngress{}, false
	}
	ingress := Ingress{group: l.deployment, network: network}
	profile, ok := ingress.PrivateProfile(l.managed.revision, consent)
	if !ok || !l.matchesFrontend(consent.Target) || g.CheckLANHost(consent.LAN, consent.Listener) != nil {
		return ManagedIngress{}, false
	}
	if l.Advance(ctx, Inspection{Sample: sample}) != (g.Step{Action: "done"}) || !l.ingressMembers() {
		return ManagedIngress{}, false
	}
	profile.state.id = l.ManagedID()
	bound := *l // Keep the original shared start even if the caller reuses its variable.
	profile.state.managed = &bound
	return ManagedIngress{profile}, true
}

func (l *Lifecycle) matchesFrontend(route g.LocalRoute) bool {
	for _, s := range l.candidate.Runtime.Group.Services {
		if s.ID == l.candidate.Runtime.Group.FrontendService {
			return route.Frontend == (g.Member{Instance: l.instance, Service: s.ID}) && route.Port == uint16(*s.InternalPort)
		}
	}
	return false
}

// A ready observation alone must not stand in for required deliveries.
func (l *Lifecycle) ingressMembers() bool {
	if l.managed.stopped || l.managed.pending != "" || len(l.containers) != len(l.images) {
		return false
	}
	for id := range l.images {
		if l.containers[id] == "" {
			return false
		}
	}
	for id := range l.managed.recipients {
		receipt := l.managed.receipts[id]
		if !receipt.accepted || receipt.container != l.containers[id] {
			return false
		}
		s := receipt.session.version.ref.state
		s.mu.Lock()
		live := receipt.session.live()
		s.mu.Unlock()
		if !live {
			return false
		}
	}
	return true
}

func (p ManagedIngress) RevokeLAN() { p.profile.RevokeLAN() }

// ReviewExchange uses the lifecycle clock. Supply a new combined
// observation with the managed ID, exact consent and live service areas.
func (p ManagedIngress) ReviewExchange(ctx context.Context, x AppExchange, sample NetworkSample) Finding {
	s := p.profile.state
	if s == nil || s.managed == nil {
		return Disabled
	}
	return p.profile.ReviewExchange(ctx, x, s.managed.managed.clock, sample)
}
