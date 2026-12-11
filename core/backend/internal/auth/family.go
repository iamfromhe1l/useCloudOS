package auth

import (
	"context"
	"errors"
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
