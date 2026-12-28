package groupreview

import (
	"context"
	"errors"
	"time"

	"usecloudos/backend/internal/appmanager"
	"usecloudos/backend/internal/apppackage"
	g "usecloudos/backend/internal/manifest/groupcandidate"
	"usecloudos/backend/internal/registry"
)

// Lifecycle is an offline review of a single verified distribution. No
// method returns a runtime, host path, credentials or install permission.
type Lifecycle struct {
	deployment
	order      g.GroupPlan
	containers map[string]string // observed IDs within one attempt, never permissions
	attempt    *g.Attempt
	intent     g.Intent
	managed    *managedStart
}

// deployment is shared by the lifecycle and LAN reviews. Its declaration
// is parsed once from immutable evidence and never supplied by the request.
type deployment struct {
	manager   *appmanager.Manager
	instance  g.Instance
	signature apppackage.Signature
	data      g.DataPlan
	retained  g.DataIdentity
	candidate g.GroupCandidate
	images    map[string]string
}

// Begin parses only the immutable signed declaration. The platform supplies
// the installation generation, reviewed mapping and retained identity.
// These are internal inputs, never fields supplied by a manifest or client.
// An attempt belongs to a single serialized caller. It is not persisted.
func Begin(m *appmanager.Manager, release apppackage.GroupEvidence, instance g.Instance, owners g.DataOwners, retained g.DataIdentity, intent g.Intent) (*Lifecycle, error) {
	d, err := bind(m, release, instance, owners, retained)
	if err != nil {
		return nil, err
	}
	return begin(d, intent)
}

func begin(d deployment, intent g.Intent) (*Lifecycle, error) {
	order, err := d.candidate.Plan()
	if err != nil {
		return nil, err
	}
	attempt, err := d.candidate.Begin(intent)
	if err != nil {
		return nil, err
	}
	return &Lifecycle{
		deployment: d, order: order, attempt: attempt, intent: intent,
		containers: make(map[string]string, len(d.images)),
	}, nil
}

func bind(m *appmanager.Manager, release apppackage.GroupEvidence, instance g.Instance, owners g.DataOwners, retained g.DataIdentity) (deployment, error) {
	return bindPlan(m, release, instance, retained, func(c g.GroupCandidate) (g.DataPlan, error) { return c.PlanData(owners) })
}

func bindPlan(m *appmanager.Manager, release apppackage.GroupEvidence, instance g.Instance, retained g.DataIdentity, plan func(g.GroupCandidate) (g.DataPlan, error)) (deployment, error) {
	raw, digest, sig := release.Declaration()
	if digest == "" || digest != instance.Digest {
		return deployment{}, errors.New("group archive mismatch")
	}
	c, err := g.ParseGroupCandidate(raw)
	if err != nil {
		return deployment{}, err
	}
	data, err := plan(c)
	if err != nil {
		return deployment{}, err
	}
	if m == nil || m.Repository == nil || !data.MatchesInstance(instance) || retained == (g.DataIdentity{}) {
		return deployment{}, errors.New("invalid group review identity")
	}
	images := map[string]string{}
	for _, s := range c.Runtime.Group.Services {
		images[s.ID] = s.Image
	}
	return deployment{manager: m, instance: instance, signature: sig, data: data, retained: retained, candidate: c, images: images}, nil
}

// MemberState is normalized inspection evidence. The platform must prove
// ownership, exact mount set and isolation before populating it. A missing
// observation is not absence. Absent members carry no configuration.
type MemberState struct {
	g.ServiceObservation
	ContainerID, Image, NetworkMode, RestartPolicy string
	// Non-nil (including empty) means all actual volumes were accounted for.
	Volumes []Volume
}

// Volume is a logical ownership comparison, not a mount specification.
type Volume struct {
	Owner  g.Member
	Target string
}

// Inspection is supplied afresh by the platform, including its current
// installation generation independently of labels on surviving containers.
type Inspection struct {
	Current g.Instance
	Roots   g.DataRoots
	Members map[g.Member]MemberState
	// Managed calls supply only Sample. Its inner Inspection supplies ServiceData
	// instead of legacy Volumes, atomically with the member observations.
	Sample      NetworkSample
	ServiceData map[g.Member]g.DataObservation
}

// Status is read-only. It neither spends readiness budget nor confirms a
// pending action. Withdraw positive status immediately on loss of evidence.
func (l *Lifecycle) Status(ctx context.Context, view Inspection) g.GroupObservation {
	live := l.snapshot(ctx, &view, true)
	if live == nil {
		return g.GroupObservation{State: "unknown"}
	}
	return l.order.Observe(live)
}

// Advance proposes one step only. An invalid snapshot permanently closes
// this attempt. A later explicit stop/remove can still be reviewed after
// revocation, but only for the original registration and exact members.
func (l *Lifecycle) Advance(ctx context.Context, view Inspection) g.Step {
	if l == nil || l.attempt == nil {
		return g.Step{Action: "blocked"}
	}
	live := l.snapshot(ctx, &view, l.intent == g.StartGroup)
	if live != nil {
		l.rememberContainers(view)
	}
	step := l.attempt.Advance(live)
	if l.managed != nil && l.intent == g.StartGroup && !l.managed.permits(step, l.containers[step.Service]) {
		l.attempt.Abort()
		return g.Step{Action: "blocked"}
	}
	return step
}

// Allocate once in begin. Copies and the managed stop review share this
// history under the same serialized caller. Absence cannot erase a known ID.
func (l *Lifecycle) rememberContainers(view Inspection) {
	for member, s := range view.Members {
		if s.ContainerID != "" {
			l.containers[member.Service] = s.ContainerID
		}
	}
}

func (l *Lifecycle) snapshot(ctx context.Context, view *Inspection, requireTrust bool) map[string]g.ServiceObservation {
	if l == nil || ctx == nil || ctx.Err() != nil {
		return nil
	}
	var observation NetworkObservation
	var now time.Time
	if l.managed != nil {
		if (l.managed.stopped && requireTrust) || view.Sample == nil || view.Current != (g.Instance{}) || view.Roots != (g.DataRoots{}) || view.Members != nil || view.ServiceData != nil {
			return nil
		}
		var ok bool
		observation, now, ok = l.managed.observe(ctx, view.Sample)
		if !ok {
			return nil
		}
		*view = observation.Inspection
	} else if view.Sample != nil || view.ServiceData != nil {
		return nil
	}
	live := l.deployment.inspect(*view, l.containers, l.managed != nil)
	if live == nil {
		return nil
	}
	roots := view.Roots
	rows, err := l.manager.Repository.List(ctx)
	if err != nil || ctx.Err() != nil {
		return nil
	}
	if roots.AppData != l.manager.DataRoot {
		return nil
	}
	if l.managed != nil {
		intent := l.intent
		if requireTrust {
			intent = g.StartGroup
		}
		if l.data.CheckServiceData(intent, roots, rows, l.retained, view.ServiceData) != nil {
			return nil
		}
	} else if requireTrust {
		current, err := l.data.CheckPlacement(roots, rows)
		if err != nil || l.retained.CheckContinuity(current) != nil {
			return nil
		}
	} else if l.data.CheckRetained(roots, rows, l.retained) != nil {
		return nil
	}
	var found bool
	for _, row := range rows {
		if row.Manifest.Metadata.ID != l.instance.App {
			continue
		}
		if l.managed != nil && (row.UpdatedAt.After(observation.Captured) || requireTrust && row.Snapshot() != l.managed.revision) {
			return nil
		}
		if found || !l.matches(row) {
			return nil
		}
		if requireTrust && Publisher(ctx, l.manager, l.instance.Digest, l.signature)(row) != nil {
			return nil
		}
		found = true
	}
	if l.managed != nil && !l.managed.fresh(now, observation.Expires) {
		return nil
	}
	if !found || ctx.Err() != nil {
		return nil
	}
	return live
}

func (l deployment) matches(row registry.Application) bool {
	return row.Manifest.Metadata.Version == l.instance.Version && row.Manifest.Runtime.Type == g.GroupCandidateType &&
		row.Digest == l.instance.Digest && row.ContentDigest == l.signature.Digest && row.PublisherKey == l.signature.KeyID && row.PublisherName == l.signature.PublisherName
}

func (l deployment) inspectMembers(view Inspection, priorIDs map[string]string) map[string]g.ServiceObservation {
	if view.ServiceData != nil || view.Sample != nil {
		return nil
	}
	return l.inspect(view, priorIDs, false)
}

func (l deployment) inspect(view Inspection, priorIDs map[string]string, managed bool) map[string]g.ServiceObservation {
	members := view.Members
	if l.instance != view.Current || l.manager == nil || l.manager.Repository == nil || len(members) != len(l.images) {
		return nil
	}
	live := make(map[string]g.ServiceObservation, len(members))
	seen := map[string]bool{}
	for id, image := range l.images {
		member := g.Member{Instance: l.instance, Service: id}
		s, ok := members[member]
		if !ok {
			return nil
		}
		if managed && (s.Volumes != nil || view.ServiceData[member].State != s.ServiceObservation) {
			return nil
		}
		live[id] = s.ServiceObservation
		if s.Execution == g.ExecutionAbsent {
			if s.ContainerID != "" || s.Image != "" || s.NetworkMode != "" || s.RestartPolicy != "" || s.Volumes != nil {
				return nil
			}
			continue
		}
		if s.ContainerID == "" || seen[s.ContainerID] {
			return nil
		}
		seen[s.ContainerID] = true
		if prior := priorIDs[id]; prior != "" && s.ContainerID != prior {
			return nil
		}
		if s.Image != image || s.NetworkMode != "none" || s.RestartPolicy != "no" || (!managed && s.Volumes == nil) {
			return nil
		}
		if managed {
			continue
		}
		if target, persistent := l.data.Target(id); persistent {
			if len(s.Volumes) != 1 || s.Volumes[0] != (Volume{Owner: member, Target: target}) {
				return nil
			}
		} else if len(s.Volumes) != 0 {
			return nil
		}
	}
	return live
}
