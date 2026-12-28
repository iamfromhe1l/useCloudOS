package groupreview

import (
	"context"

	"usecloudos/backend/internal/apppackage"
	g "usecloudos/backend/internal/manifest/groupcandidate"
)

// ReviewScope is a platform lookup key, never part of the display payload.
// Obtain the expected installation and revision independently of the sample.
type ReviewScope struct {
	Instance g.Instance `json:"-"`
	Revision string     `json:"-"`
	Start    NetworkID  `json:"-"`
}

// ReviewState is a closed vocabulary emitted by this reviewer. In particular
// there is no installed, installable, backed-up or rollback-ready result.
type ReviewState string

const (
	ReviewUnknown       ReviewState = "unknown"
	ReviewBlocked       ReviewState = "blocked"
	ReviewCandidate     ReviewState = "candidate"
	ReviewSigned        ReviewState = "signature-matched-offline"
	ReviewRegistered    ReviewState = "registration-matched-offline"
	ReviewRetained      ReviewState = "retained-area-observed"
	ReviewRequired      ReviewState = "required"
	ReviewConfigured    ReviewState = "delivery-confirmed-offline"
	ReviewIsolated      ReviewState = "isolation-observed"
	ReviewDefaultOff    ReviewState = "default-off"
	ReviewRevoked       ReviewState = "revoked"
	ReviewStale         ReviewState = "stale"
	ReviewSelected      ReviewState = "selection-matched-offline"
	ReviewExchangeMatch ReviewState = "exchange-matched-offline"
	ReviewAbsent        ReviewState = "absent"
	ReviewStopped       ReviewState = "stopped"
	ReviewStarting      ReviewState = "starting"
	ReviewHealthy       ReviewState = "healthy-observation"
	ReviewDegraded      ReviewState = "degraded"
	ReviewFailed        ReviewState = "failed"
)

// ReviewProjection contains only display codes. Consume synchronously under
// the caller's scope. Never persist, merge or authorize from a projection.
type ReviewProjection struct {
	Package       ReviewState `json:"package"`
	Production    ReviewState `json:"production"`
	Registration  ReviewState `json:"registration"`
	Start         ReviewState `json:"start"`
	Config        ReviewState `json:"config"`
	Data          ReviewState `json:"data"`
	Cache         ReviewState `json:"cache"`
	ReadOnlyMedia ReviewState `json:"readOnlyMedia"`
	Credentials   ReviewState `json:"credentials"`
	Isolation     ReviewState `json:"isolation"`
	LANDefault    ReviewState `json:"lanDefault"`
	LAN           ReviewState `json:"lan"`
	Interface     ReviewState `json:"interface"`
	ConfigBackup  ReviewState `json:"configBackup"`
	LibraryBackup ReviewState `json:"libraryBackup"`
	MediaBackup   ReviewState `json:"mediaBackup"`
	Rollback      ReviewState `json:"rollback"`
}

func unknownReview() ReviewProjection {
	return ReviewProjection{
		Package: ReviewUnknown, Production: ReviewBlocked, Registration: ReviewUnknown, Start: ReviewUnknown,
		Config: ReviewUnknown, Data: ReviewUnknown, Cache: ReviewUnknown, ReadOnlyMedia: ReviewUnknown,
		Credentials: ReviewUnknown, Isolation: ReviewUnknown, LANDefault: ReviewDefaultOff, LAN: ReviewUnknown, Interface: ReviewUnknown,
		ConfigBackup: ReviewUnknown, LibraryBackup: ReviewUnknown, MediaBackup: ReviewUnknown, Rollback: ReviewUnknown,
	}
}

// ProjectCandidate only compares an unsigned declaration to a catalog entry.
// A catalog version cannot stand in for the signed archive or an installation.
func ProjectCandidate(app, version string, raw []byte) ReviewProjection {
	out := unknownReview()
	c, err := g.ParseGroupCandidate(raw)
	if err == nil && c.Metadata.ID == app && c.Metadata.Version == version {
		out.Package = ReviewCandidate
	}
	return out
}

// ProjectArchive compares sealed ReviewGroupEvidence against an independent
// archive pin. It cannot assert current publisher trust or registration.
func ProjectArchive(app, version, digest string, evidence apppackage.GroupEvidence) ReviewProjection {
	raw, actual, _ := evidence.Declaration()
	if actual == "" || actual != digest {
		return unknownReview()
	}
	out := ProjectCandidate(app, version, raw)
	if out.Package == ReviewCandidate {
		out.Package = ReviewSigned
	}
	return out
}

// ProjectManaged uses only a private observation. Default-off describes the
// policy, not evidence of the state of any separate LAN selection.
func (l *Lifecycle) ProjectManaged(ctx context.Context, scope ReviewScope, sample NetworkSample) ReviewProjection {
	return l.project(ctx, scope, sample, nil, AppExchange{})
}

// ProjectExchange requires a combined observation. A Finding from a prior
// call carries no identity and is deliberately not accepted as input.
func (p ManagedIngress) ProjectExchange(ctx context.Context, scope ReviewScope, x AppExchange, sample NetworkSample) ReviewProjection {
	s := p.profile.state
	if s == nil || s.managed == nil {
		return unknownReview()
	}
	return s.managed.project(ctx, scope, sample, &p, x)
}

func (l *Lifecycle) project(ctx context.Context, scope ReviewScope, sample NetworkSample, ingress *ManagedIngress, x AppExchange) ReviewProjection {
	unknown := unknownReview()
	if l == nil || l.managed == nil || l.intent != g.StartGroup || l.managed.stopped || ctx == nil || ctx.Err() != nil ||
		scope.Instance != l.instance || scope.Revision != l.managed.revision || scope.Start != l.ManagedID() {
		return unknown
	}
	if ingress != nil && ingress.profile.state.revoked.Load() {
		unknown.LAN = ReviewRevoked
		return unknown
	}
	if sample == nil {
		return unknown
	}

	// Retain the exact observation consumed by the existing review for this
	// call only. No second read of registry, network or placement.
	var v NetworkObservation
	capture := func(ctx context.Context) (NetworkObservation, error) {
		var err error
		v, err = sample(ctx)
		return v, err
	}
	out := unknown
	if ingress != nil {
		result := ingress.ReviewExchange(ctx, x, capture)
		if result != OfflineMatch {
			if ingress.profile.state.revoked.Load() {
				unknown.LAN = ReviewRevoked
			} else if result == Stale && v.Inspection.Current == scope.Instance {
				unknown.LAN = ReviewStale
			}
			return unknown
		}
		out.LAN, out.Interface = ReviewSelected, ReviewExchangeMatch
		out.Start = ReviewHealthy // ReviewManagedHTTPS requires all members healthy.
	} else {
		view := Inspection{Sample: capture}
		live := l.snapshot(ctx, &view, true)
		if live == nil {
			return unknown
		}
		switch l.order.Observe(live).State {
		case "ready":
			out.Start = ReviewHealthy
		case "stopped":
			out.Start = ReviewAbsent
			for _, state := range live {
				if state.Execution == g.ExecutionStopped {
					out.Start = ReviewStopped
					break
				}
			}
		case "starting":
			out.Start = ReviewStarting
		case "degraded":
			out.Start = ReviewDegraded
		case "failed":
			out.Start = ReviewFailed
		default:
			return unknown
		}
	}
	out.Package, out.Registration, out.Isolation = ReviewSigned, ReviewRegistered, ReviewIsolated
	for member := range v.Inspection.ServiceData {
		// CheckServiceData has already matched every retained source, even for
		// detached members. Report roles without paths, identifiers or counts.
		for _, vol := range l.data.Volumes(member) {
			switch vol.Role {
			case g.Config:
				out.Config = ReviewRetained
			case g.Data:
				out.Data = ReviewRetained
			case g.Cache:
				out.Cache = ReviewRetained
			case g.Media:
				out.ReadOnlyMedia = ReviewRetained
			}
		}
	}
	// ingressMembers checks the shared receipt window, expected container
	// identities and absence of a pending delivery without consuming a step.
	confirmed := l.ingressMembers()
	for id := range l.managed.recipients {
		member := g.Member{Instance: l.instance, Service: id}
		if v.Inspection.Members[member].ContainerID == "" {
			confirmed = false
		}
	}
	if out.Start == ReviewHealthy && !confirmed {
		return unknown
	}
	if len(l.managed.recipients) > 0 {
		switch {
		case confirmed:
			out.Credentials = ReviewConfigured
		case len(l.managed.receipts) == 0:
			out.Credentials = ReviewRequired
		}
	}
	if !l.managed.fresh(v.Captured, v.Expires) || ctx.Err() != nil || l.managed.stopped {
		return unknown
	}
	if ingress != nil && ingress.profile.state.revoked.Load() {
		unknown.LAN = ReviewRevoked
		return unknown
	}
	return out
}
