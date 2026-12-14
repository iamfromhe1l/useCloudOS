//go:build linux

package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestPrepareFamilyEntrypoint(t *testing.T) {
	root := filepath.Join(t.TempDir(), "family")
	t.Setenv("USECLOUD_FAMILY_ROOT", root)
	if err := runArgs([]string{"--prepare-family"}); err == nil {
		t.Fatal("unconfigured preparation succeeded")
	}
	for _, dir := range []string{root, filepath.Join(root, "metadata"), filepath.Join(root, "documents")} {
		if err := os.Mkdir(dir, 0700); err != nil {
			t.Fatal(err)
		}
	}
	if err := runArgs([]string{"--prepare-family"}); err != nil {
		t.Fatal(err)
	}
	if err := runArgs([]string{"--prepare-family"}); err == nil {
		t.Fatal("repeat preparation succeeded")
	}
}
