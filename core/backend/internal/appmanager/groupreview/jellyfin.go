package groupreview

import (
	"errors"
	"strings"

	g "usecloudos/backend/internal/manifest/groupcandidate"
	"usecloudos/backend/internal/registry"
)

const jellyfinService = "jellyfin"
const jellyfinPort = 8096

// JellyfinSelection comes from independent platform inputs. Library identifies
// the exact explicitly selected area, not a path, scan result or access grant.
// Image is an expected reference, not evidence of provenance.
type JellyfinSelection struct {
	Instance g.Instance
	Image    string
	Library  g.AreaID
}

// JellyfinPlan is an unsigned offline candidate. No Engine or admission handle.
type JellyfinPlan struct {
	member    g.Member
	data      g.DataPlan
	candidate g.GroupCandidate
}

// PlanJellyfin fixes the service profile outside the package. Never accept
// host mount options, privilege switches or probe URLs from the declaration.
func PlanJellyfin(raw []byte, selection JellyfinSelection, areas []g.ServiceArea) (JellyfinPlan, error) {
	invalid := errors.New("incompatible Jellyfin candidate")
	c, err := g.ParseGroupCandidate(raw)
	if err != nil || len(c.Runtime.Group.Services) != 1 || len(c.Permissions) != 1 || len(areas) != 3 || selection.Library == (g.AreaID{}) {
		return JellyfinPlan{}, invalid
	}
	service := c.Runtime.Group.Services[0]
	if service.ID != jellyfinService || !service.PersistentData || service.InternalPort == nil || *service.InternalPort != jellyfinPort ||
		service.Image != selection.Image || !strings.HasPrefix(service.Image, "ghcr.io/jellyfin/jellyfin@sha256:") {
		return JellyfinPlan{}, invalid
	}
	requirements := []g.DataRequirement{
		{Service: jellyfinService, Role: g.Config, Target: "/config", Access: g.ReadWrite},
		{Service: jellyfinService, Role: g.Cache, Target: "/cache", Access: g.ReadWrite},
		{Service: jellyfinService, Role: g.Media, Target: "/media", Access: g.ReadOnly},
	}
	data, err := c.PlanServiceData(selection.Instance, requirements, areas)
	if err != nil {
		return JellyfinPlan{}, invalid
	}
	member := g.Member{Instance: selection.Instance, Service: jellyfinService}
	for _, v := range data.Volumes(member) {
		if v.Role == g.Media && v.Source == selection.Library {
			return JellyfinPlan{member, data, c}, nil
		}
	}
	return JellyfinPlan{}, invalid
}

// Data returns the same immutable plan used by managed placement and
// continuity checks. The caller must still verify actual backing and grants.
func (p JellyfinPlan) Data() g.DataPlan { return p.data }

// JellyfinAttempt binds a serialized group attempt to one reviewed placement.
// Discard after cancellation. An inconsistent sample closes this attempt.
type JellyfinAttempt struct {
	order    *g.Attempt
	intent   g.Intent
	member   g.Member
	data     g.DataPlan
	retained g.DataIdentity
}

func (p JellyfinPlan) Begin(intent g.Intent, member g.Member, retained g.DataIdentity) (*JellyfinAttempt, error) {
	if p.member.Service == "" || member != p.member {
		return nil, errors.New("unbound Jellyfin member")
	}
	order, err := p.candidate.Begin(intent)
	if err != nil {
		return nil, err
	}
	return &JellyfinAttempt{order, intent, member, p.data, retained}, nil
}

func (a *JellyfinAttempt) Advance(roots g.DataRoots, rows []registry.Application, observed map[g.Member]g.DataObservation) g.Step {
	blocked := g.Step{Action: "blocked"}
	if a == nil || a.order == nil {
		return blocked
	}
	if a.data.CheckServiceData(a.intent, roots, rows, a.retained, observed) != nil {
		a.order.Abort()
		return blocked
	}
	return a.order.Advance(map[string]g.ServiceObservation{a.member.Service: observed[a.member].State})
}

// JellyfinProbe describes an internal expectation only. A response match
// alone cannot prove service ownership, a usable library or playback.
type JellyfinProbe struct {
	Port         uint16
	Method, Path string
	Status       int
}

func (p JellyfinPlan) Probe(member g.Member) (JellyfinProbe, bool) {
	if p.member.Service == "" || p.member != member {
		return JellyfinProbe{}, false
	}
	return JellyfinProbe{jellyfinPort, "GET", "/health", 200}, true
}

// JellyfinPreview separates proposed use from observed review states.
// Only this projection is intended for future presentation.
type JellyfinPreview struct {
	Review        ReviewProjection `json:"review"`
	ConfigPolicy  string           `json:"configPolicy"`
	CachePolicy   string           `json:"cachePolicy"`
	LibraryPolicy string           `json:"libraryPolicy"`
	Login         string           `json:"login"`
}

func (p JellyfinPlan) Preview() JellyfinPreview {
	out := JellyfinPreview{Review: unknownReview()}
	if p.member.Service == "" {
		return out
	}
	out.Review.Package = ReviewCandidate
	out.ConfigPolicy = "retain-rw"
	out.CachePolicy = "disposable-rw"
	out.LibraryPolicy = "selected-ro"
	out.Login = "upstream"
	return out
}
