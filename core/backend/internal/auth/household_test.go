package auth

import (
	"context"
	"fmt"
	"net/http/httptest"
	"strings"
	"testing"
)

type householdFixture struct {
	accounts    map[string]string
	generations map[string]string
	sequence    int
}

func (f *householdFixture) Administrator(_ context.Context, id string) (bool, error) {
	return id == "owner", nil
}
func (f *householdFixture) Candidates(context.Context) ([]HouseholdCandidate, error) {
	result := []HouseholdCandidate{}
	for id, name := range f.accounts {
		result = append(result, HouseholdCandidate{ID: id, Name: name, Member: f.generations[id] != ""})
	}
	return result, nil
}
func (f *householdFixture) EligibleMembers(context.Context) ([]FamilyMember, error) {
	result := []FamilyMember{}
	for id, generation := range f.generations {
		if name := f.accounts[id]; name != "" {
			result = append(result, FamilyMember{ID: id, Subject: id, DisplayName: name, Generation: generation})
		}
	}
	return result, nil
}
func (f *householdFixture) Enroll(_ context.Context, id string) error {
	if f.accounts[id] == "" {
		return ErrHouseholdAccountUnavailable
	}
	if f.generations[id] == "" {
		f.sequence++
		f.generations[id] = fmt.Sprintf("fixture-generation-%d", f.sequence)
	}
	return nil
}
func (f *householdFixture) Exclude(_ context.Context, id string) error {
	delete(f.generations, id)
	return nil
}

func TestHouseholdManagementLifecycle(t *testing.T) {
	repo := &householdFixture{accounts: map[string]string{"owner": "Owner", "sam": "Sam"}, generations: map[string]string{}}
	handler := HouseholdManagement{Repository: repo}.Handler()
	owner := Principal{ID: "owner", Role: "admin"}
	request := func(actor Principal, method, path string, status int) string {
		t.Helper()
		req := httptest.NewRequest(method, path, nil)
		req = req.WithContext(context.WithValue(req.Context(), principalKey{}, actor))
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, req)
		if recorder.Code != status {
			t.Fatalf("%s %s: %d %s", method, path, recorder.Code, recorder.Body.String())
		}
		return recorder.Body.String()
	}
	if got := request(owner, "GET", "/api/v1/family/members", 200); !strings.Contains(got, `"member":false`) {
		t.Fatalf("expected non-enrolled candidates: %s", got)
	}
	request(owner, "PUT", "/api/v1/family/members/owner", 204)
	request(owner, "PUT", "/api/v1/family/members/sam", 204)
	first := repo.generations["sam"]
	request(owner, "PUT", "/api/v1/family/members/sam", 204)
	if repo.generations["sam"] != first {
		t.Fatal("repeat enrollment changed generation")
	}
	sam := Principal{ID: "sam", Role: "user", FamilySubject: "sam"}
	ctx := context.WithValue(context.Background(), principalKey{}, sam)
	if identity, err := ResolveFamilyIdentity(ctx, repo); err != nil || identity.Actor.Generation != first {
		t.Fatalf("confirmed member: %+v %v", identity, err)
	}
	request(owner, "DELETE", "/api/v1/family/members/sam", 204)
	if _, err := ResolveFamilyIdentity(ctx, repo); err == nil {
		t.Fatal("excluded member must not be eligible")
	}
	request(owner, "PUT", "/api/v1/family/members/sam", 204)
	if repo.generations["sam"] == first || repo.generations["sam"] == "" {
		t.Fatal("explicit re-enrollment requires new generation")
	}
	if got := request(owner, "GET", "/api/v1/family/members", 200); strings.Contains(got, "fixture-generation") {
		t.Fatal("internal generation is not management display data")
	}
	request(sam, "GET", "/api/v1/family/members", 403)
	request(Principal{ID: "development", Role: "admin"}, "GET", "/api/v1/family/members", 403)
}
