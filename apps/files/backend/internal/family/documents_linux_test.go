//go:build linux

package family

import (
	"context"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestOrdinaryFamilyDocumentLifecycle(t *testing.T) {
	root := t.TempDir()
	metadata := filepath.Join(root, "metadata")
	documents := filepath.Join(root, "documents")
	for _, directory := range []string{metadata, documents} {
		if err := os.Mkdir(directory, 0700); err != nil {
			t.Fatal(err)
		}
	}
	repo, err := OpenFileRepository(metadata)
	if err != nil {
		t.Fatal(err)
	}
	defer repo.Close()
	if err := repo.Initialize(); err != nil {
		t.Fatal(err)
	}
	members := &fixtureMembers{eligible: map[string]bool{"alex": true, "sam": true}}
	catalog, err := New(repo, members)
	if err != nil {
		t.Fatal(err)
	}
	store, err := OpenDocuments(catalog, documents, 1024)
	if err != nil {
		t.Fatal(err)
	}
	folder, err := store.Create("alex", "Recipes")
	if err != nil {
		t.Fatal(err)
	}
	if err := store.Upload(context.Background(), "alex", folder.ID, "recipe.txt", strings.NewReader("fictional recipe")); err != nil {
		t.Fatal(err)
	}
	if err := catalog.SetGrant("alex", folder.ID, "sam", View); err != nil {
		t.Fatal(err)
	}
	if err := store.Read("sam", folder.ID, "recipe.txt", func(file *os.File) error {
		data, err := io.ReadAll(file)
		if err != nil {
			return err
		}
		if string(data) != "fictional recipe" {
			t.Fatalf("unexpected document %q", data)
		}
		return nil
	}); err != nil {
		t.Fatal(err)
	}
	if err := catalog.SetGrant("alex", folder.ID, "sam", Edit); err != nil {
		t.Fatal(err)
	}
	if err := store.Mkdir("sam", folder.ID, "Desserts"); err != nil {
		t.Fatal(err)
	}
	if err := store.Upload(context.Background(), "sam", folder.ID, "Desserts/note.txt", strings.NewReader("fictional dessert")); err != nil {
		t.Fatal(err)
	}
	entries, total, err := store.List("alex", folder.ID, "Desserts", 0, 100)
	if err != nil || total != 1 || entries[0].Path != "Desserts/note.txt" {
		t.Fatalf("unexpected listing %+v %d %v", entries, total, err)
	}
	if err := catalog.Revoke("alex", folder.ID, "sam"); err != nil {
		t.Fatal(err)
	}
	if got := mustList(t, catalog, "sam"); len(got.SharedWithMe) != 0 {
		t.Fatal("revoked share still listed")
	}
	if err := store.Close(); err != nil {
		t.Fatal(err)
	}
	reopened, err := New(repo, members)
	if err != nil {
		t.Fatal(err)
	}
	second, err := OpenDocuments(reopened, documents, 1024)
	if err != nil {
		t.Fatal(err)
	}
	defer second.Close()
	if _, _, err := second.List("sam", folder.ID, "", 0, 100); !errors.Is(err, ErrDenied) {
		t.Fatalf("revoked folder result: %v", err)
	}
	if err := second.Read("alex", folder.ID, "Desserts/note.txt", func(file *os.File) error {
		data, err := io.ReadAll(file)
		if err != nil {
			return err
		}
		if string(data) != "fictional dessert" {
			t.Fatalf("unexpected reopened document %q", data)
		}
		return nil
	}); err != nil {
		t.Fatal(err)
	}
}
