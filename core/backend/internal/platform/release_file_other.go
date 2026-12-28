//go:build !linux

package platform

func readReviewArchive(root, name string) ([]byte, func() bool, bool) { return nil, nil, false }
