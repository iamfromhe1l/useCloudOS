//go:build linux

package family

import (
	"errors"
	"io"
	"path/filepath"
)

// PrepareFresh initializes only an explicitly prepared, empty family layout.
// Call offline as the Files service identity before starting the service.
// Directory creation and ownership remain the platform's responsibility.
func PrepareFresh(directory string) error {
	if filepath.Base(directory) != "family" {
		return ErrUnavailable
	}
	root, err := OpenFileRepository(directory)
	if err != nil {
		return ErrUnavailable
	}
	defer root.Close()
	entries, err := root.root.ReadDir(3)
	if (err != nil && !errors.Is(err, io.EOF)) || len(entries) != 2 {
		return ErrUnavailable
	}
	for _, entry := range entries {
		if !entry.IsDir() || (entry.Name() != "metadata" && entry.Name() != "documents") {
			return ErrUnavailable
		}
	}
	metadata, err := OpenFileRepository(filepath.Join(directory, "metadata"))
	if err != nil {
		return ErrUnavailable
	}
	defer metadata.Close()
	documents, err := OpenFileRepository(filepath.Join(directory, "documents"))
	if err != nil {
		return ErrUnavailable
	}
	defer documents.Close()
	for _, repository := range []*FileRepository{metadata, documents} {
		entries, err := repository.root.ReadDir(1)
		if !errors.Is(err, io.EOF) || len(entries) != 0 {
			return ErrUnavailable
		}
	}
	return metadata.Initialize()
}
