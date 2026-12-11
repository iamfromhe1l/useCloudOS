package family

import (
	"errors"
	"reflect"
	"testing"
)

type fixtureMembers struct {
	eligible    map[string]bool
	unavailable bool
	generations map[string]string
}

func (m *fixtureMembers) Current(id string) (string, bool, error) {
	if m.unavailable {
		return "", false, ErrUnavailable
	}
	if !m.eligible[id] {
		return "", false, nil
	}
	if value := m.generations[id]; value != "" {
		return value, true, nil
	}
	return "fixture-generation-1", true, nil
}

type fixtureRepository struct {
	state       Snapshot
	unavailable bool
}

func (r *fixtureRepository) Load() (Snapshot, error) {
	if r.unavailable {
		return Snapshot{}, ErrUnavailable
	}
	return clone(r.state), nil
}
func (r *fixtureRepository) Save(state Snapshot) error {
	if r.unavailable {
		return ErrUnavailable
	}
	r.state = clone(state)
	return nil
}

func newFixture(t *testing.T) (*Catalog, *fixtureRepository, *fixtureMembers) {
	t.Helper()
	repository := &fixtureRepository{}
	members := &fixtureMembers{eligible: map[string]bool{"alex": true, "sam": true, "lee": true}}
	catalog, err := New(repository, members)
	if err != nil {
		t.Fatal(err)
	}
	return catalog, repository, members
}
func mustList(t *testing.T, c *Catalog, actor string) Listing {
	t.Helper()
	listing, err := c.List(actor)
	if err != nil {
		t.Fatal(err)
	}
	return listing
}

func TestFamilyFolderLifecycle(t *testing.T) {
	c, repository, members := newFixture(t)
	folder, err := c.Create("alex", "Holiday photos")
	if err != nil {
		t.Fatal(err)
	}
	other, err := c.Create("sam", "My notes")
	if err != nil {
		t.Fatal(err)
	}
	if folder.ID == other.ID {
		t.Fatal("distinct folders expected")
	}
	if got := mustList(t, c, "sam"); len(got.MyFolders) != 1 || len(got.SharedWithMe) != 0 {
		t.Fatalf("unexpected own listing: %+v", got)
	}
	if err := c.SetGrant("alex", folder.ID, "sam", View); err != nil {
		t.Fatal(err)
	}
	if got := mustList(t, c, "sam").SharedWithMe; len(got) != 1 || got[0].Capabilities != (Capabilities{View: true}) {
		t.Fatalf("unexpected view grant: %+v", got)
	}
	if got, err := c.Get("sam", folder.ID); err != nil || got.Capabilities != (Capabilities{View: true}) {
		t.Fatalf("unexpected current view grant: %+v %v", got, err)
	}
	if err := c.SetGrant("alex", folder.ID, "sam", Edit); err != nil {
		t.Fatal(err)
	}
	if got := mustList(t, c, "sam").SharedWithMe; len(got) != 1 || got[0].Capabilities != (Capabilities{View: true, Edit: true}) {
		t.Fatalf("unexpected edit grant: %+v", got)
	}
	if err := c.SetGrant("sam", folder.ID, "lee", View); !errors.Is(err, ErrDenied) {
		t.Fatalf("recipient onward sharing: %v", err)
	}
	if got := mustList(t, c, "lee"); len(got.SharedWithMe) != 0 {
		t.Fatal("unexpected granting to unrelated member")
	}
	if grants, err := c.Grants("alex", folder.ID); err != nil || grants["sam"] != Edit {
		t.Fatalf("owner grants: %v %v", grants, err)
	}
	reopened, err := New(repository, members)
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(mustList(t, c, "sam"), mustList(t, reopened, "sam")) {
		t.Fatal("reopened snapshot changed listing")
	}
	if err := reopened.Revoke("alex", folder.ID, "sam"); err != nil {
		t.Fatal(err)
	}
	if got := mustList(t, reopened, "sam"); len(got.MyFolders) != 1 || len(got.SharedWithMe) != 0 {
		t.Fatalf("unexpected after revoke: %+v", got)
	}
	if _, err := reopened.Get("sam", folder.ID); !errors.Is(err, ErrDenied) {
		t.Fatalf("revoked folder result: %v", err)
	}
}

func TestUnavailableSaveKeepsPreviousMetadata(t *testing.T) {
	c, repository, members := newFixture(t)
	folder, err := c.Create("alex", "Family recipes")
	if err != nil {
		t.Fatal(err)
	}
	repository.unavailable = true
	if err := c.SetGrant("alex", folder.ID, "sam", View); !errors.Is(err, ErrUnavailable) {
		t.Fatalf("save result: %v", err)
	}
	repository.unavailable = false
	if _, err := c.List("sam"); !errors.Is(err, ErrUnavailable) {
		t.Fatalf("unconfirmed repository result: %v", err)
	}
	c, err = New(repository, members)
	if err != nil {
		t.Fatal(err)
	}
	if got := mustList(t, c, "sam"); len(got.SharedWithMe) != 0 {
		t.Fatal("failed commit must not change listing")
	}
	members.unavailable = true
	if _, err := c.List("alex"); !errors.Is(err, ErrUnavailable) {
		t.Fatalf("member source result: %v", err)
	}
}

func TestRetiredMemberMetadataRetained(t *testing.T) {
	c, repository, members := newFixture(t)
	folder, err := c.Create("alex", "Family notes")
	if err != nil {
		t.Fatal(err)
	}
	if err := c.SetGrant("alex", folder.ID, "sam", View); err != nil {
		t.Fatal(err)
	}
	delete(members.eligible, "sam")
	if _, err := c.List("sam"); !errors.Is(err, ErrDenied) {
		t.Fatalf("retired member result: %v", err)
	}
	if len(repository.state.Folders) != 1 || repository.state.Folders[0].Grants["sam"] != View {
		t.Fatal("retirement must not delete metadata")
	}
	if err := c.Revoke("alex", folder.ID, "sam"); err != nil {
		t.Fatal(err)
	}
	if len(repository.state.Folders[0].Grants) != 0 {
		t.Fatal("owner revocation was not retained")
	}
}

func TestRetiredOwnerRetainsFolderWithoutAvailableShare(t *testing.T) {
	c, repository, members := newFixture(t)
	folder, err := c.Create("alex", "Family recipes")
	if err != nil {
		t.Fatal(err)
	}
	if err := c.SetGrant("alex", folder.ID, "sam", View); err != nil {
		t.Fatal(err)
	}
	delete(members.eligible, "alex")
	if got := mustList(t, c, "sam"); len(got.SharedWithMe) != 0 {
		t.Fatal("inactive owner share is not available")
	}
	if len(repository.state.Folders) != 1 || repository.state.Folders[0].Grants["sam"] != View {
		t.Fatal("retained metadata changed")
	}
}

func TestNewMembershipRequiresExplicitGrant(t *testing.T) {
	c, _, members := newFixture(t)
	folder, err := c.Create("alex", "Family notes")
	if err != nil {
		t.Fatal(err)
	}
	if err := c.SetGrant("alex", folder.ID, "sam", View); err != nil {
		t.Fatal(err)
	}
	members.generations = map[string]string{"sam": "fixture-generation-2"}
	if got := mustList(t, c, "sam"); len(got.SharedWithMe) != 0 {
		t.Fatal("previous generation is not current")
	}
	if err := c.SetGrant("alex", folder.ID, "sam", Edit); err != nil {
		t.Fatal(err)
	}
	if got := mustList(t, c, "sam"); len(got.SharedWithMe) != 1 || !got.SharedWithMe[0].Capabilities.Edit {
		t.Fatalf("explicit renewed grant: %+v", got)
	}
}
