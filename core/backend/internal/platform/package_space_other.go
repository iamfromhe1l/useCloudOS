//go:build !linux

package platform

import "context"

// No pathname fallback on systems without openat2.
func measurePackages(context.Context, string, []packageRow) {}
