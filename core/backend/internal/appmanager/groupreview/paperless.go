package groupreview

import (
	"context"
	"errors"
	"fmt"
	"slices"

	"usecloudos/backend/internal/apppackage/upstreamlock"
	g "usecloudos/backend/internal/manifest/groupcandidate"
	"usecloudos/backend/internal/registry"
)

// PaperlessSelection is an internal proposal. No host paths, credentials,
// configurable ports or commands enter this boundary.
type PaperlessSelection struct {
	Instance    g.Instance             `json:"-"`
	Revision    string                 `json:"-"`
	Areas       [6]PaperlessArea       `json:"-"`
	Credentials [3]PaperlessCredential `json:"-"`
}

// Dedicated means exclusive app-private backing outside all external
// roots, including scanners and other sync services. Never infer from ID.
type PaperlessArea struct {
	Service, Target    string
	ID                 g.AreaID
	Dedicated, NoLinks bool
}

// Scope IDs distinguish independent synthetic recipient sets. They cannot
// deliver material. No SecretSession is opened for an unsupported layout.
type PaperlessCredential struct {
	Scope      [16]byte
	Purpose    SecretPurpose
	Recipients [2]string
}

func (PaperlessSelection) Format(s fmt.State, _ rune) { fmt.Fprint(s, "[paperless proposal]") }

// PaperlessSnapshot is a single fresh server decision including complete
// peer and registry inventories. Never populate it from request fields.
type PaperlessSnapshot struct {
	Selection PaperlessSelection     `json:"-"`
	Peers     []PaperlessSelection   `json:"-"`
	Roots     g.DataRoots            `json:"-"`
	Rows      []registry.Application `json:"-"`
}

type PaperlessAuthority interface {
	CurrentPaperless(context.Context, g.Instance) (PaperlessSnapshot, bool)
}

type PaperlessPlan struct {
	selection PaperlessSelection
	authority PaperlessAuthority
	data      g.DataPlan
	retained  g.DataIdentity
	candidate g.GroupCandidate
}

func (PaperlessPlan) Format(s fmt.State, _ rune) { fmt.Fprint(s, "[paperless review]") }

func (s PaperlessSelection) valid() bool {
	targets := [6][2]string{
		{"web", "/usr/src/paperless/data"}, {"web", "/usr/src/paperless/media"},
		{"web", "/usr/src/paperless/consume"}, {"web", "/usr/src/paperless/export"},
		{"database", "/var/lib/postgresql"}, {"broker", "/data"},
	}
	for j, a := range s.Areas {
		if [2]string{a.Service, a.Target} != targets[j] || !a.Dedicated || !a.NoLinks || a.ID == (g.AreaID{}) {
			return false
		}
		for _, prior := range s.Areas[:j] {
			if prior.ID == a.ID {
				return false
			}
		}
	}
	want := [3][2]string{{"web", "database"}, {"web", "broker"}, {"web", ""}}
	purpose := [3]SecretPurpose{DatabaseLogin, ServiceLogin, ServiceLogin}
	for j, c := range s.Credentials {
		if c.Scope == ([16]byte{}) || c.Purpose != purpose[j] || c.Recipients != want[j] {
			return false
		}
		for _, prior := range s.Credentials[:j] {
			if prior.Scope == c.Scope {
				return false
			}
		}
	}
	return true
}

func (p PaperlessPlan) checkedPlacement(ctx context.Context) (g.DataIdentity, bool) {
	if ctx == nil || ctx.Err() != nil || p.authority == nil {
		return g.DataIdentity{}, false
	}
	snapshot, ok := p.authority.CurrentPaperless(ctx, p.selection.Instance)
	s, others := snapshot.Selection, snapshot.Peers
	if !ok || s != p.selection || others == nil {
		return g.DataIdentity{}, false
	}
	for _, peer := range others {
		if !peer.valid() || peer.Instance.App == "" || peer.Instance.App == s.Instance.App {
			return g.DataIdentity{}, false
		}
		for _, a := range s.Areas {
			for _, b := range peer.Areas {
				if a.ID == b.ID {
					return g.DataIdentity{}, false
				}
			}
		}
		for _, a := range s.Credentials {
			for _, b := range peer.Credentials {
				if a.Scope == b.Scope {
					return g.DataIdentity{}, false
				}
			}
		}
	}
	// CheckPlacement requires a unique exact ID/version/digest, app-data
	// grant and declaration, canonical root and non-overlapping registry.
	identity, err := p.data.CheckPlacement(snapshot.Roots, snapshot.Rows)
	if err != nil {
		return g.DataIdentity{}, false
	}
	for _, row := range snapshot.Rows {
		if row.Manifest.Metadata.ID == s.Instance.App {
			// Snapshot does not cover publisher revocation, grants or paths.
			return identity, !row.PublisherRevoked && !row.UpdatedAt.IsZero() && row.Snapshot() == s.Revision && ctx.Err() == nil
		}
	}
	return g.DataIdentity{}, false
}

func (p PaperlessPlan) current(ctx context.Context) bool {
	identity, ok := p.checkedPlacement(ctx)
	return ok && p.retained.CheckContinuity(identity) == nil
}

// Compare metadata only. The PostgreSQL index remains outside the supported profile.
func paperlessShape(c g.GroupCandidate) bool {
	group := c.Runtime.Group
	if group.FrontendService != "web" || len(group.Services) != 3 || len(c.Permissions) != 1 || c.Permissions[0] != "storage.app-data" {
		return false
	}
	meta, err := upstreamlock.PaperlessSnapshot()
	if err != upstreamlock.ErrPaperlessProfile || meta.Release != "v3.6.3" || meta.Platform != "linux/amd64" ||
		meta.Webserver.Service != "webserver" || meta.DB.Service != "db" || meta.Broker.Service != "broker" {
		return false
	}
	pins := map[string]upstreamlock.PaperlessImage{"web": meta.Webserver, "database": meta.DB, "broker": meta.Broker}
	for _, svc := range group.Services {
		pin, ok := pins[svc.ID]
		if !ok || !svc.PersistentData || svc.Image != pin.Repository+"@"+pin.ManifestDigest {
			return false
		}
		if svc.ID == "web" {
			if svc.InternalPort == nil || *svc.InternalPort != 8000 || !slices.Equal(svc.DependsOn, []string{"database", "broker"}) {
				return false
			}
		} else if svc.InternalPort != nil || len(svc.DependsOn) != 0 {
			return false
		}
	}
	return true
}

// PlanPaperless uses DataPlan solely for registry/root checks on the three
// services. Its logical /data targets never describe the six image mounts.
func PlanPaperless(ctx context.Context, raw []byte, s PaperlessSelection, auth PaperlessAuthority) (PaperlessPlan, error) {
	invalid := errors.New("unconfirmed Paperless proposal")
	c, err := g.ParseGroupCandidate(raw)
	if err != nil || !paperlessShape(c) || !s.valid() {
		return PaperlessPlan{}, invalid
	}
	var req []g.DataRequirement
	var areas []g.ServiceArea
	for _, j := range []int{0, 4, 5} {
		a := s.Areas[j]
		req = append(req, g.DataRequirement{Service: a.Service, Role: g.Data, Target: "/data", Access: g.ReadWrite})
		areas = append(areas, g.ServiceArea{App: s.Instance.App, Generation: s.Instance.Generation, Service: a.Service, Role: g.Data, Source: a.ID})
	}
	data, err := c.PlanServiceData(s.Instance, req, areas)
	if err != nil {
		return PaperlessPlan{}, invalid
	}
	p := PaperlessPlan{selection: s, authority: auth, data: data, candidate: c}
	identity, ok := p.checkedPlacement(ctx)
	if !ok {
		return PaperlessPlan{}, invalid
	}
	p.retained = identity
	return p, nil
}

// SameAllocation compares two independently reviewed proposals across
// recreation. It cannot establish survival of bytes or grant access.
func (p PaperlessPlan) SameAllocation(ctx context.Context, next PaperlessPlan) bool {
	return p.selection == next.selection && p.retained.CheckContinuity(next.retained) == nil && p.current(ctx) && next.current(ctx)
}

// PaperlessSample models the complete allowed edge set for one attempt.
// PrivateOnly requires exclusive membership and default-deny outside these
// two edges, including no GUI listener published to the host or LAN.
type PaperlessSample struct {
	Revision    string                            `json:"-"`
	PrivateOnly bool                              `json:"-"`
	Edges       [2]PaperlessEdge                  `json:"-"`
	States      map[g.Member]g.ServiceObservation `json:"-"`
}

type PaperlessEdge struct {
	From, To g.Member
	Port     uint16
}

// ReviewStart compares proposal observations only. Never issue a route.
func (p PaperlessPlan) ReviewStart(ctx context.Context, samples []PaperlessSample) bool {
	if len(samples) == 0 || len(samples) > g.WaitLimit+2*3+1 || !p.current(ctx) {
		return false
	}
	attempt, err := p.candidate.Begin(g.StartGroup)
	if err != nil {
		return false
	}
	member := func(id string) g.Member { return g.Member{Instance: p.selection.Instance, Service: id} }
	edges := [2]PaperlessEdge{{member("web"), member("database"), 5432}, {member("web"), member("broker"), 6379}}
	for j, sample := range samples {
		if sample.Revision != p.selection.Revision || !sample.PrivateOnly || sample.Edges != edges || len(sample.States) != 3 || !p.current(ctx) {
			return false
		}
		states := make(map[string]g.ServiceObservation, 3)
		for _, svc := range p.candidate.Runtime.Group.Services {
			o, ok := sample.States[member(svc.ID)]
			if !ok {
				return false
			}
			states[svc.ID] = o
		}
		// A pre-existing running frontend cannot prove an ordered start
		// while either dependency is absent or unhealthy.
		if states["web"].Execution == g.ExecutionRunning {
			for _, id := range []string{"database", "broker"} {
				if states[id].Execution != g.ExecutionRunning || states[id].Health != g.HealthReady {
					return false
				}
			}
		}
		switch attempt.Advance(states).Action {
		case "done":
			return j == len(samples)-1 && p.current(ctx)
		case "create", "start", "wait":
		default:
			return false
		}
	}
	return false
}

type PaperlessPreview struct {
	Review       ReviewProjection `json:"review"`
	ImageProfile ReviewState      `json:"imageProfile"`
	Placement    ReviewState      `json:"placement"`
	GUI          ReviewState      `json:"gui"`
	RussianOCR   ReviewState      `json:"russianOCR"`
	Restore      ReviewState      `json:"restore"`
}

func (p PaperlessPlan) Preview(ctx context.Context) PaperlessPreview {
	v := PaperlessPreview{Review: unknownReview(), ImageProfile: ReviewBlocked, Placement: ReviewBlocked, GUI: ReviewBlocked, RussianOCR: ReviewUnknown, Restore: ReviewUnknown}
	if p.current(ctx) {
		v.Review.Package = ReviewCandidate
	}
	return v
}
