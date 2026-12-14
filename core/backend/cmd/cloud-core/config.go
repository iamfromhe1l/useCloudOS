package main

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

func validateRoots(apps, data, shared, sockets, units string) error {
	for _, value := range []string{apps, data, shared, sockets, units} {
		if !filepath.IsAbs(value) || filepath.Clean(value) != value || strings.ContainsAny(value, " \t\r\n%\\") {
			return fmt.Errorf("platform filesystem paths must be clean absolute paths without whitespace/specifiers")
		}
		switch value {
		case "/", "/data", "/var", "/etc", "/usr", "/run", "/tmp":
			return fmt.Errorf("refusing broad platform filesystem root")
		}
	}
	paths := []string{apps, data, shared}
	for i, a := range paths {
		for j, b := range paths {
			if i != j && (a == b || strings.HasPrefix(a, b+string(filepath.Separator))) {
				return fmt.Errorf("package, app-data and shared-storage roots must not overlap")
			}
		}
	}
	return nil
}

// Family storage is an explicit pre-provisioned sibling of app-private data.
// It is never a user-selected host path and never part of app-data purge.
func validateFamilyRoot(root, data string, otherRoots ...string) error {
	if root == "" {
		return nil
	}
	if root != filepath.Join(filepath.Dir(data), "family") || !filepath.IsAbs(root) || filepath.Clean(root) != root || strings.ContainsAny(root, " \t\r\n%\\") {
		return fmt.Errorf("family root must be the dedicated sibling of platform app-data")
	}
	resolved, err := filepath.EvalSymlinks(root)
	if err != nil || resolved != root {
		return fmt.Errorf("family root must be pre-provisioned without symbolic aliases")
	}
	info, err := os.Lstat(root)
	if err != nil || !info.IsDir() || info.Mode().Perm()&0077 != 0 {
		return fmt.Errorf("family root must be a private directory")
	}
	for _, path := range append(otherRoots, data) {
		paths := []string{path}
		if resolved, err := filepath.EvalSymlinks(path); err == nil {
			paths = append(paths, resolved)
		}
		for _, candidate := range paths {
			if candidate == root || strings.HasPrefix(root, candidate+string(filepath.Separator)) || strings.HasPrefix(candidate, root+string(filepath.Separator)) {
				return fmt.Errorf("family root must not overlap platform storage")
			}
		}
	}
	return nil
}
