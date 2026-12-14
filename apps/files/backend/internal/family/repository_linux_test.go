//go:build linux

package family

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func TestPrivateMetadataReopen(t *testing.T) {
	root := filepath.Join(t.TempDir(), "metadata")
	if err := os.Mkdir(root, 0700); err != nil {
		t.Fatal(err)
	}
	repository, err := OpenFileRepository(root)
	if err != nil {
		t.Fatal(err)
	}
	defer repository.Close()
	members := &fixtureMembers{eligible: map[string]bool{"alex": true, "sam": true}}
	if _, err := New(repository, members); !errors.Is(err, ErrUnavailable) {
		t.Fatalf("missing catalog: %v", err)
	}
	if err := repository.Initialize(); err != nil {
		t.Fatal(err)
	}
	first, err := New(repository, members)
	if err != nil {
		t.Fatal(err)
	}
	folder, err := first.Create("alex", "Family photos")
	if err != nil {
		t.Fatal(err)
	}
	if err := first.SetGrant("alex", folder.ID, "sam", Edit); err != nil {
		t.Fatal(err)
	}
	if err := repository.Initialize(); !errors.Is(err, ErrUnavailable) {
		t.Fatalf("existing catalog initialize: %v", err)
	}
	reopened, err := OpenFileRepository(root)
	if err != nil {
		t.Fatal(err)
	}
	defer reopened.Close()
	catalog, err := New(reopened, members)
	if err != nil {
		t.Fatal(err)
	}
	got := mustList(t, catalog, "sam")
	if len(got.SharedWithMe) != 1 || got.SharedWithMe[0].ID != folder.ID || !got.SharedWithMe[0].Capabilities.Edit {
		t.Fatalf("unexpected restored metadata: %+v", got)
	}
	info, err := os.Stat(filepath.Join(root, metadataName))
	if err != nil || info.Mode().Perm() != 0600 {
		t.Fatalf("metadata mode: %v %v", info, err)
	}
}

func TestPriorDevelopmentCatalogRemainsUntouched(t *testing.T) {
	root := filepath.Join(t.TempDir(), "metadata")
	if err := os.Mkdir(root, 0700); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(root, metadataName)
	old := []byte(`{"version":2,"snapshot":{"folders":[]}}`)
	if err := os.WriteFile(path, old, 0600); err != nil {
		t.Fatal(err)
	}
	repository, err := OpenFileRepository(root)
	if err != nil {
		t.Fatal(err)
	}
	defer repository.Close()
	if _, err := repository.Load(); !errors.Is(err, ErrUnavailable) {
		t.Fatalf("prior format result: %v", err)
	}
	if err := repository.Initialize(); !errors.Is(err, ErrUnavailable) {
		t.Fatalf("prior format reinitialization: %v", err)
	}
	if content, err := os.ReadFile(path); err != nil || string(content) != string(old) {
		t.Fatalf("prior catalog changed: %v", err)
	}
}
