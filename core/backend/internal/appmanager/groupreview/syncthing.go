package groupreview

import (
	"context"
	"errors"
	"fmt"

	"usecloudos/backend/internal/apppackage/upstreamlock"
	g "usecloudos/backend/internal/manifest/groupcandidate"
	"usecloudos/backend/internal/registry"
)

type SyncMode string

const (
	ReceiveOnly SyncMode = "receiveonly"
	SendReceive SyncMode = "sendreceive"
)

// SyncthingSelection is internal review input, never a grant or wire format.
// State holds the private device identity, configuration and index together.
type SyncthingSelection struct {
	Instance g.Instance `json:"-"`
	Image    string     `json:"-"`
	State    g.AreaID   `json:"-"`
	Folder   g.AreaID   `json:"-"`
	Mode     SyncMode   `json:"-"`
	Revision string     `json:"-"`
}

func (SyncthingSelection) Format(s fmt.State, _ rune) { fmt.Fprint(s, "[syncthing selection]") }

// SyncAuthority represents an independent, current server decision for the
// exact dedicated app-owned folder. No production implementation exists.
// Deny unless the backing is exclusive, outside personal and shared roots,
// isolated from private state, and explicitly approved for RW in this mode.
// Return all other managed area identities. A nil inventory is unknown.
type SyncAuthority interface {
	CurrentSyncSelection(context.Context, g.Instance) (SyncthingSelection, []g.DataIdentity, bool)
}

type SyncthingPlan struct {
	selection SyncthingSelection
	candidate g.GroupCandidate
	data      g.DataPlan
	retained  g.DataIdentity
	authority SyncAuthority
}

func (SyncthingPlan) Format(s fmt.State, _ rune) { fmt.Fprint(s, "[syncthing candidate]") }

func (p SyncthingPlan) current(ctx context.Context) bool {
	if ctx == nil || ctx.Err() != nil || p.authority == nil {
		return false
	}
	actual, peers, ok := p.authority.CurrentSyncSelection(ctx, p.selection.Instance)
	if !ok || peers == nil || actual != p.selection {
		return false
	}
	for _, other := range peers {
		if p.retained.CheckDisjoint(other) != nil {
			return false
		}
	}
	return ctx.Err() == nil
}

// PlanSyncthing compares logical areas only. The upstream /var/syncthing
// volume and home layout are intentionally NOT mapped by this profile.
func PlanSyncthing(ctx context.Context, raw []byte, s SyncthingSelection, authority SyncAuthority, areas []g.ServiceArea, roots g.DataRoots, rows []registry.Application) (SyncthingPlan, error) {
	invalid := errors.New("unconfirmed Syncthing proposal")
	if len(areas) != 2 || s.State == (g.AreaID{}) || s.Folder == (g.AreaID{}) || s.State == s.Folder || (s.Mode != ReceiveOnly && s.Mode != SendReceive) || len(s.Revision) != 64 {
		return SyncthingPlan{}, invalid
	}
	c, err := g.ParseGroupCandidate(raw)
	if err != nil || len(c.Runtime.Group.Services) != 1 || len(c.Permissions) != 1 {
		return SyncthingPlan{}, invalid
	}
	svc := c.Runtime.Group.Services[0]
	// Only the locked platform leaf may be described. ErrDigestOnly never
	// authorizes execution or attests to the linked provenance descriptor.
	meta, err := upstreamlock.SyncthingSnapshot()
	if err != upstreamlock.ErrDigestOnly || meta.Release != "v2.2.0" || meta.Platform != "linux/amd64" ||
		svc.ID != "syncthing" || !svc.PersistentData || svc.InternalPort == nil || *svc.InternalPort != 8384 ||
		svc.Image != s.Image || s.Image != meta.Repository+"@"+meta.ManifestDigest {
		return SyncthingPlan{}, invalid
	}
	p := SyncthingPlan{selection: s, candidate: c, authority: authority}
	if ctx == nil || ctx.Err() != nil || authority == nil {
		return SyncthingPlan{}, invalid
	}
	for _, area := range areas {
		if !(area.Role == g.Config && area.Source == s.State || area.Role == g.Data && area.Source == s.Folder) {
			return SyncthingPlan{}, invalid
		}
	}
	p.data, err = c.PlanServiceData(s.Instance, []g.DataRequirement{
		{Service: svc.ID, Role: g.Config, Target: "/config", Access: g.ReadWrite},
		{Service: svc.ID, Role: g.Data, Target: "/data", Access: g.ReadWrite},
	}, areas)
	if err != nil {
		return SyncthingPlan{}, invalid
	}
	p.retained, err = p.data.CheckPlacement(roots, rows)
	if err != nil || !p.matchesRevision(rows) || !p.current(ctx) {
		return SyncthingPlan{}, invalid
	}
	return p, nil
}

func (p SyncthingPlan) matchesRevision(rows []registry.Application) bool {
	for _, row := range rows {
		if row.Manifest.Metadata.ID == p.selection.Instance.App {
			return row.Has("storage.app-data") && !row.UpdatedAt.IsZero() && row.Snapshot() == p.selection.Revision
		}
	}
	return false
}

// ReviewTransition consumes a serialized synthetic sequence. No proposals,
// targets, identities or runnable operations escape. Remove is unsupported.
func (p SyncthingPlan) ReviewTransition(ctx context.Context, intent g.Intent, roots g.DataRoots, rows []registry.Application, samples []map[g.Member]g.DataObservation) bool {
	if (intent != g.StartGroup && intent != g.StopGroup) || len(samples) == 0 || len(samples) > g.WaitLimit+3 || !p.current(ctx) {
		return false
	}
	attempt, err := p.candidate.Begin(intent)
	if err != nil {
		return false
	}
	member := g.Member{Instance: p.selection.Instance, Service: "syncthing"}
	for j, sample := range samples {
		if len(sample) != 1 || !p.matchesRevision(rows) || !p.current(ctx) || p.data.CheckServiceData(intent, roots, rows, p.retained, sample) != nil {
			return false
		}
		step := attempt.Advance(map[string]g.ServiceObservation{member.Service: sample[member].State})
		switch step.Action {
		case "done":
			return j == len(samples)-1 && p.current(ctx)
		case "create", "start", "wait", "stop":
		default:
			return false
		}
	}
	return false
}

// SyncthingPreview contains proposed policies, never device or folder details.
type SyncthingPreview struct {
	Review       ReviewProjection `json:"review"`
	ProposedMode SyncMode         `json:"proposedMode,omitempty"`
	PrivateState string           `json:"privateState,omitempty"`
	FolderPolicy string           `json:"folderPolicy,omitempty"`
	Deletions    string           `json:"deletions,omitempty"`
	Layout       ReviewState      `json:"layout"`
	PeerPolicy   ReviewState      `json:"peerPolicy"`
	Devices      ReviewState      `json:"devices"`
	Mobile       ReviewState      `json:"mobile"`
	FolderBackup ReviewState      `json:"folderBackup"`
}

func (p SyncthingPlan) Preview(ctx context.Context) SyncthingPreview {
	out := SyncthingPreview{Review: unknownReview(), Layout: ReviewBlocked, PeerPolicy: ReviewBlocked, Devices: ReviewUnknown, Mobile: ReviewUnknown, FolderBackup: ReviewUnknown}
	if p.current(ctx) {
		out.Review.Package = ReviewCandidate
		out.PrivateState = "retain-private"
		out.FolderPolicy = "dedicated-rw"
		out.ProposedMode = p.selection.Mode
		out.Deletions = "may-propagate"
	}
	return out
}
