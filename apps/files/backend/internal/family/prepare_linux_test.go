//go:build linux

package family

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func TestPrepareFreshLifecycle(t *testing.T) {
	root := filepath.Join(t.TempDir(), "family")
	if err := PrepareFresh(root); !errors.Is(err, ErrUnavailable) {
		t.Fatalf("unconfigured: %v", err)
	}
	for _, path := range []string{root, filepath.Join(root, "metadata"), filepath.Join(root, "documents")} {
		if err := os.Mkdir(path, 0700); err != nil {
			t.Fatal(err)
		}
	}
	note := filepath.Join(root, "documents", "note.txt")
	if err := os.WriteFile(note, []byte("fictional document"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := PrepareFresh(root); !errors.Is(err, ErrUnavailable) {
		t.Fatalf("nonempty documents: %v", err)
	}
	if content, err := os.ReadFile(note); err != nil || string(content) != "fictional document" {
		t.Fatalf("document changed: %v", err)
	}
	if err := os.Remove(note); err != nil {
		t.Fatal(err)
	}
	if err := PrepareFresh(root); err != nil {
		t.Fatal(err)
	}
	repository, err := OpenFileRepository(filepath.Join(root, "metadata"))
	if err != nil {
		t.Fatal(err)
	}
	defer repository.Close()
	members := &fixtureMembers{eligible: map[string]bool{"alex": true}}
	catalog, err := New(repository, members)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := catalog.Create("alex", "Notes"); err != nil {
		t.Fatal(err)
	}
	if err := PrepareFresh(root); !errors.Is(err, ErrUnavailable) {
		t.Fatalf("repeat preparation: %v", err)
	}
	got, err := repository.Load()
	if err != nil || len(got.Folders) != 1 || got.Folders[0].Name != "Notes" {
		t.Fatalf("metadata not retained: %+v %v", got, err)
	}
}
