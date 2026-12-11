//go:build linux

package family

import (
	"context"
	"net/http"
)

// ConfirmedMember mirrors the narrow internal contract produced by Core
// ResolveFamilyIdentity. The generation is not frontend display data.
type ConfirmedMember struct {
	ID         string `json:"id"`
	Subject    string `json:"subject"`
	Name       string `json:"name"`
	Generation string `json:"generation"`
}

type ConfirmedIdentity struct {
	Actor   ConfirmedMember   `json:"actor"`
	Members []ConfirmedMember `json:"members"`
}

type ConfirmedIdentitySource func(context.Context) (ConfirmedIdentity, error)

type immutableMembers map[string]ConfirmedMember

func (m immutableMembers) Current(id string) (string, bool, error) {
	member, ok := m[id]
	return member.Generation, ok, nil
}

func confirmedSnapshot(identity ConfirmedIdentity) (immutableMembers, error) {
	if len(identity.Members) > 256 || identity.Actor.ID == "" {
		return nil, ErrUnavailable
	}
	result := immutableMembers{}
	ids := map[string]bool{}
	for _, member := range identity.Members {
		if member.ID == "" || member.Subject == "" || ids[member.ID] || member.Name == "" || member.Generation == "" {
			return nil, ErrUnavailable
		}
		if _, exists := result[member.Subject]; exists {
			return nil, ErrUnavailable
		}
		ids[member.ID] = true
		result[member.Subject] = member
	}
	if actor, ok := result[identity.Actor.Subject]; !ok || actor != identity.Actor {
		return nil, ErrUnavailable
	}
	return result, nil
}

// ConfirmedHandler consumes a fresh trusted Core identity for each request;
// each immutable member view shares the catalog's one committed state and
// synchronization. No member data is taken from browser parameters. The
// gateway mount still requires a separately qualified durable root and
// the normal narrow Files-only capability.
func (d *Documents) ConfirmedHandler(source ConfirmedIdentitySource) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if source == nil {
			fail(w, ErrUnavailable)
			return
		}
		identity, err := source(r.Context())
		if err != nil {
			fail(w, ErrUnavailable)
			return
		}
		members, err := confirmedSnapshot(identity)
		if err != nil {
			fail(w, err)
			return
		}
		// Share only the catalog storage/lock, never mutate or replace a
		// global identity provider for another concurrent request.
		scoped := &Documents{catalog: &Catalog{catalogState: d.catalog.catalogState, members: members}, storage: d.storage}
		picker := make([]MemberView, 0, len(identity.Members))
		for _, member := range identity.Members {
			picker = append(picker, MemberView{ID: member.Subject, Name: member.Name})
		}
		scoped.Handler(
			func(context.Context) (string, error) { return identity.Actor.Subject, nil },
			func(context.Context) ([]MemberView, error) { return picker, nil },
		).ServeHTTP(w, r)
	})
}
