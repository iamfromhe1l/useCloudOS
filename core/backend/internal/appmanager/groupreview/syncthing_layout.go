package groupreview

import (
	"context"
	"fmt"

	g "usecloudos/backend/internal/manifest/groupcandidate"
	"usecloudos/backend/internal/registry"
)

// EntrypointUser describes the effective user at entrypoint invocation,
// before any privilege drop. Directory ownership cannot establish it.
type EntrypointUser uint8

const (
	EntrypointUnknown EntrypointUser = iota
	EntrypointRoot
	EntrypointNonRoot
)

// SyncthingLayoutSample describes a proposed complete image mapping even
// before creation. Observation.Attached describes only current attachments.
// Internal fixture evidence, never accept this from an API or manifest.
type SyncthingLayoutSample struct {
	EntrypointUser EntrypointUser
	Member         g.Member
	Observation    g.DataObservation
	Volumes        []g.DataVolume
	// Only an existing, inspected configuration with exactly this folder.
	Folders []SyncFolder
	// Positive facts required at every step, including recreate.
	PrivateHome, DedicatedFolder, DisjointBacking, NoSymlinks       bool
	NonRootOwner, UnmodifiedEntrypoint, NoOverrides, NoCapabilities bool
	ConfigPresent, DefaultFolderAbsent, NetworkDisabled             bool
}

type SyncFolder struct {
	Path string
	Mode SyncMode
}

func (SyncthingLayoutSample) Format(s fmt.State, _ rune)   { fmt.Fprint(s, "[syncthing layout sample]") }
func (SyncthingLayoutSample) MarshalJSON() ([]byte, error) { return []byte("{}"), nil }

// ReviewImageLayout is a synthetic consistency check only. It never returns
// mount instructions or changes Preview.Layout, admission or network policy.
func (p SyncthingPlan) ReviewImageLayout(ctx context.Context, intent g.Intent, roots g.DataRoots, rows []registry.Application, samples []SyncthingLayoutSample) bool {
	if len(samples) == 0 || len(samples) > g.WaitLimit+3 || !p.current(ctx) {
		return false
	}
	s := p.selection
	member := g.Member{Instance: s.Instance, Service: "syncthing"}
	home := g.DataVolume{Role: g.Config, Source: s.State, Target: "/var/syncthing", Access: g.ReadWrite}
	folder := g.DataVolume{Role: g.Data, Source: s.Folder, Target: "/data", Access: g.ReadWrite}
	exact := func(v []g.DataVolume) bool {
		return len(v) == 2 && ((v[0] == home && v[1] == folder) || (v[1] == home && v[0] == folder))
	}
	logical := make([]map[g.Member]g.DataObservation, 0, len(samples))
	for _, sample := range samples {
		if sample.Member != member || !exact(sample.Volumes) ||
			!sample.PrivateHome || !sample.DedicatedFolder || !sample.DisjointBacking || !sample.NoSymlinks ||
			sample.EntrypointUser != EntrypointNonRoot ||
			!sample.NonRootOwner || !sample.UnmodifiedEntrypoint || !sample.NoOverrides || !sample.NoCapabilities ||
			!sample.ConfigPresent || !sample.DefaultFolderAbsent || !sample.NetworkDisabled ||
			len(sample.Folders) != 1 || sample.Folders[0] != (SyncFolder{Path: folder.Target, Mode: s.Mode}) {
			return false
		}
		o := sample.Observation
		if o.State.Execution != g.ExecutionAbsent {
			if !exact(o.Attached) {
				return false
			}
			// Project only after checking both complete sets. Never rewrite input
			// or permit the image target in the generic DataPlan.
			config := home
			config.Target = "/config"
			o.Attached = []g.DataVolume{config, folder}
		} else if len(o.Attached) != 0 {
			return false
		}
		logical = append(logical, map[g.Member]g.DataObservation{member: o})
	}
	return p.ReviewTransition(ctx, intent, roots, rows, logical)
}
