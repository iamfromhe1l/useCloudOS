package auth

import (
	"context"
	"errors"
	"time"
)

var ErrFamilyIdentityUnavailable = errors.New("family identity unavailable")

// FamilyMember is the minimal read-only identity supplied to the family
// contour by a Core-owned eligibility/lifecycle provider. Generation changes
// whenever earlier sharing eligibility ends; it is not a session token.
type FamilyMember struct {
	ID          string `json:"id"`
	Subject     string `json:"subject"`
	DisplayName string `json:"name"`
	Generation  string `json:"generation"`
}

// FamilyDirectory must provide a current, bounded snapshot. Existing users
// alone are not proof of family eligibility, and an active flag alone cannot
// distinguish a retired/reinstated account. No default directory is supplied.
type FamilyDirectory interface {
	EligibleMembers(context.Context) ([]FamilyMember, error)
}

type FamilyIdentity struct {
	Actor   FamilyMember   `json:"actor"`
	Members []FamilyMember `json:"members"`
}

// ResolveFamilyIdentity binds only the existing authenticated Core principal
// to an explicit family directory. This is not a new global role or grant.
// The gateway integration must still enforce the normal app/route grants;
// this function does not authorize or mount an application endpoint.
func ResolveFamilyIdentity(ctx context.Context, directory FamilyDirectory) (FamilyIdentity, error) {
	principal := User(ctx)
	if principal.ID == "" || principal.FamilySubject == "" || (principal.Role != "admin" && principal.Role != "user") || directory == nil {
		return FamilyIdentity{}, ErrFamilyIdentityUnavailable
	}
	members, err := directory.EligibleMembers(ctx)
	if err != nil || len(members) > 256 {
		return FamilyIdentity{}, ErrFamilyIdentityUnavailable
	}
	result := FamilyIdentity{Members: make([]FamilyMember, 0, len(members))}
	seen := map[string]bool{}
	subjects := map[string]bool{}
	for _, member := range members {
		if member.ID == "" || member.Subject == "" || subjects[member.Subject] || member.Generation == "" || member.DisplayName == "" || seen[member.ID] {
			return FamilyIdentity{}, ErrFamilyIdentityUnavailable
		}
		seen[member.ID] = true
		subjects[member.Subject] = true
		result.Members = append(result.Members, member)
		if member.ID == principal.ID && member.Subject == principal.FamilySubject {
			result.Actor = member
		}
	}
	if result.Actor.ID == "" {
		return FamilyIdentity{}, ErrFamilyIdentityUnavailable
	}
	return result, nil
}

// CurrentFamilySession confirms the original Protect session after runtime
// probes. It neither enrolls a member nor grants access to any folder.
func (a Auth) CurrentFamilySession(ctx context.Context) bool {
	if ctx == nil || ctx.Err() != nil || a.Pool == nil {
		return false
	}
	proof, ok := ctx.Value(sessionKey{}).(sessionProof)
	if !ok || proof.pool != a.Pool || proof.principal != User(ctx) ||
		!proof.generation.Valid || proof.generation.Bytes == ([16]byte{}) {
		return false
	}
	p := proof.principal
	var deadline time.Time
	err := a.Pool.QueryRow(ctx, `SELECT LEAST(s.expires_at,s.last_seen_at+interval '12 hours')`+liveSession+`
 AND s.generation=$1 AND u.id=$2 AND u.role=$3 AND u.family_subject::text=$4`,
		proof.generation, p.ID, p.Role, p.FamilySubject).Scan(&deadline)
	return err == nil && ctx.Err() == nil && time.Now().Before(deadline)
}
