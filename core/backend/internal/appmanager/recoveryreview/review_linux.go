//go:build linux

// Package recoveryreview compares offline synthetic copies. It never performs
// a restore, opens registry paths or authorizes an application operation.
package recoveryreview

import (
	"context"
	"encoding/hex"
	"errors"
	"fmt"
	"os"

	g "usecloudos/backend/internal/manifest/groupcandidate"
	"usecloudos/backend/internal/registry"
)

var ErrUnconfirmed = errors.New("app recovery evidence unconfirmed")

// Review comes from an independent server reviewer, never the file producer.
// Retained predates the exercise. Requirements must describe the complete
// reviewed layout, including disposable roles. No live adapter is provided.
type Review struct {
	Scratch      *os.File
	Instance     g.Instance
	Revision     string
	Candidate    g.GroupCandidate
	Requirements []g.DataRequirement
	Areas        []g.ServiceArea
	Retained     g.DataIdentity
	Roots        g.DataRoots
	Rows         []registry.Application
}

func (Review) Format(s fmt.State, _ rune)   { fmt.Fprint(s, "[offline recovery review]") }
func (Review) MarshalJSON() ([]byte, error) { return []byte("{}"), nil }

type Authority interface {
	Current(context.Context, g.Instance) (Review, bool)
}

type binding struct {
	instance g.Instance
	revision string
	identity g.DataIdentity
	scratch  *os.File
}

func resolve(ctx context.Context, a Authority, i g.Instance) (binding, []g.ServiceArea, bool) {
	if ctx == nil || ctx.Err() != nil || a == nil {
		return binding{}, nil, false
	}
	r, ok := a.Current(ctx, i)
	if !ok || r.Scratch == nil || r.Instance != i || len(r.Requirements) > 32 || len(r.Areas) != len(r.Requirements) {
		return binding{}, nil, false
	}
	plan, err := r.Candidate.PlanServiceData(i, r.Requirements, r.Areas)
	if err != nil {
		return binding{}, nil, false
	}
	id, err := plan.CheckPlacement(r.Roots, r.Rows)
	if err != nil || r.Retained.CheckContinuity(id) != nil {
		return binding{}, nil, false
	}
	for _, row := range r.Rows {
		if row.Manifest.Metadata.ID == i.App && (row.PublisherRevoked || row.UpdatedAt.IsZero() || row.Snapshot() != r.Revision) {
			return binding{}, nil, false
		}
	}
	var durable []g.ServiceArea
	for _, area := range r.Areas {
		switch area.Role {
		case g.Config, g.Data, g.Media:
			durable = append(durable, area)
		case g.Cache:
		default:
			return binding{}, nil, false
		}
	}
	return binding{i, r.Revision, id, r.Scratch}, durable, len(durable) > 0 && ctx.Err() == nil
}

// Manifest is opaque, in memory and bound to the original authority and
// scratch directory. There is no untrusted deserialization or hash import.
type Manifest struct {
	auth   Authority
	bound  binding
	source inventory
}

func (Manifest) Format(s fmt.State, _ rune) { fmt.Fprint(s, "[offline recovery manifest]") }

// Capture reads source/<area-id-hex>/ below a reviewer-owned, private,
// quiescent scratch directory. Keep the directory open until Verify returns.
func Capture(ctx context.Context, a Authority, i g.Instance, revision string) (Manifest, error) {
	b, areas, ok := resolve(ctx, a, i)
	if !ok || revision != b.revision {
		return Manifest{}, ErrUnconfirmed
	}
	m := Manifest{auth: a, bound: b}
	src, ok := scan(ctx, b.scratch, "source", areas, nil, m.current)
	if !ok || !m.current(ctx) {
		return Manifest{}, ErrUnconfirmed
	}
	m.source = src
	return m, nil
}

func (m Manifest) current(ctx context.Context) bool {
	b, _, ok := resolve(ctx, m.auth, m.bound.instance)
	return ok && b == m.bound
}

// Coverage reports only the all-or-nothing comparison at verification time.
// No persistent backup or application-level readiness status is issued.
type Coverage struct {
	Config, Data, Media int
	Files               int
	Bytes               int64
}

func (m Manifest) Verify(ctx context.Context) (Coverage, error) {
	b, areas, ok := resolve(ctx, m.auth, m.bound.instance)
	if !ok || b != m.bound || m.bound.scratch == nil {
		return Coverage{}, ErrUnconfirmed
	}
	copy, ok := scan(ctx, m.bound.scratch, "restored", areas, m.source.nodes, m.current)
	if !ok || len(copy.entries) != len(m.source.entries) {
		return Coverage{}, ErrUnconfirmed
	}
	for path, want := range m.source.entries {
		if got, exists := copy.entries[path]; !exists || got != want {
			return Coverage{}, ErrUnconfirmed
		}
	}
	result := Coverage{Files: copy.files, Bytes: copy.bytes}
	for _, area := range areas {
		switch area.Role {
		case g.Config:
			result.Config++
		case g.Data:
			result.Data++
		case g.Media:
			result.Media++
		}
	}
	if !m.current(ctx) {
		return Coverage{}, ErrUnconfirmed
	}
	return result, nil
}

func areaName(a g.ServiceArea) string { return hex.EncodeToString(a.Source[:]) }
