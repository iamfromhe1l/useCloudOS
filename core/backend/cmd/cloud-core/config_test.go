package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestRootOwnershipConfig(t *testing.T) {
	if err := validateRoots("/var/lib/usecloud/apps", "/var/lib/usecloud/data", "/data/shared", "/run/usecloud/apps", "/etc/systemd/system"); err != nil {
		t.Fatal(err)
	}
	for _, shared := range []string{"/", "/data", "/var/lib/usecloud", "/var/lib/usecloud/data", "/var/lib/usecloud/data/files", "relative", "/data/my storage"} {
		if validateRoots("/var/lib/usecloud/apps", "/var/lib/usecloud/data", shared, "/run/usecloud/apps", "/etc/systemd/system") == nil {
			t.Fatalf("unsafe config %s", shared)
		}
	}
}

func TestFamilyRootIsIndependentPlatformSibling(t *testing.T) {
	root := t.TempDir()
	data := filepath.Join(root, "app-data")
	family := filepath.Join(root, "family")
	if err := os.Mkdir(family, 0700); err != nil {
		t.Fatal(err)
	}
	if err := validateFamilyRoot("", data); err != nil {
		t.Fatal(err)
	}
	if err := validateFamilyRoot(family, data, filepath.Join(root, "shared")); err != nil {
		t.Fatal(err)
	}
	if err := validateFamilyRoot(filepath.Join(data, "family"), data); err == nil {
		t.Fatal("app-private data is not the independent family contour")
	}
}
