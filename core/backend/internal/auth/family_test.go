package auth

import (
	"context"
	"errors"
	"testing"
)

type familyFixture []FamilyMember

func (f familyFixture) EligibleMembers(context.Context) ([]FamilyMember, error) { return f, nil }

func TestFamilyIdentityUsesConfirmedPrincipal(t *testing.T) {
	directory := familyFixture{
		{ID: "alex", Subject: "alex", DisplayName: "Alex", Generation: "fictional-generation-1"},
		{ID: "sam", Subject: "sam", DisplayName: "Sam", Generation: "fictional-generation-2"},
	}
	ctx := context.WithValue(context.Background(), principalKey{}, Principal{ID: "sam", Role: "user", FamilySubject: "sam"})
	got, err := ResolveFamilyIdentity(ctx, directory)
	if err != nil || got.Actor.ID != "sam" || len(got.Members) != 2 {
		t.Fatalf("identity result: %+v %v", got, err)
	}
	if Allowed(Principal{ID: "sam", Role: "user"}, "storage.shared.write") {
		t.Fatal("existing shared write policy changed")
	}
	if _, err := ResolveFamilyIdentity(ctx, nil); !errors.Is(err, ErrFamilyIdentityUnavailable) {
		t.Fatalf("missing directory: %v", err)
	}
}
