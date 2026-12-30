//go:build linux

package family

import (
	"context"
	"io"
	"os"
	"path/filepath"
	"strings"

	"usecloudos/apps/files/internal/files"
)

// Documents binds the family catalog to an exclusive, platform-provisioned
// private document root. No existing shared storage root is used here.
type Documents struct {
	catalog *Catalog
	storage *files.Service
}

func OpenDocuments(catalog *Catalog, directory string, maxUpload int64) (*Documents, error) {
	if catalog == nil || maxUpload <= 0 {
		return nil, ErrUnavailable
	}
	// The provisioned document and metadata roots must be separate
	// sibling directories. This adapter is not a provisioning mechanism.
	metadata, ok := catalog.repository.(*FileRepository)
	if !ok || filepath.Dir(directory) != filepath.Dir(metadata.directory) || directory == metadata.directory {
		return nil, ErrUnavailable
	}
	root, err := OpenFileRepository(directory)
	if err != nil {
		return nil, err
	}
	info, err := root.root.Stat()
	metadataInfo, metadataErr := metadata.root.Stat()
	root.Close()
	if err != nil || metadataErr != nil || os.SameFile(info, metadataInfo) {
		return nil, ErrUnavailable
	}
	storage, err := files.New(directory, true, maxUpload)
	if err != nil {
		return nil, ErrUnavailable
	}
	return &Documents{catalog: catalog, storage: storage}, nil
}

func (d *Documents) Close() error { return d.storage.Close() }

func (d *Documents) Create(actor, name string) (FolderView, error) {
	return d.catalog.create(actor, name, d.storage.Mkdir)
}

func documentPath(folderID, relative string, allowRoot bool) (string, error) {
	if !validID(folderID) || files.ValidatePath(relative, allowRoot) != nil {
		return "", ErrInvalid
	}
	if relative == "" {
		return folderID, nil
	}
	return folderID + "/" + relative, nil
}

func (d *Documents) List(actor, folderID, relative string, offset, limit int) (entries []files.Entry, total int, err error) {
	return d.list(context.Background(), actor, folderID, relative, "name", "", offset, limit)
}

func (d *Documents) list(ctx context.Context, actor, folderID, relative, order, match string, offset, limit int) (entries []files.Entry, total int, err error) {
	if offset < 0 || offset > 1000000 || limit < 1 || limit > 500 {
		return nil, 0, ErrInvalid
	}
	err = d.catalog.withFolder(actor, folderID, false, func(_ FolderView) error {
		name, e := documentPath(folderID, relative, true)
		if e != nil {
			return e
		}
		entries, total, e = d.storage.ListVisible(ctx, name, order, match, offset, limit)
		if e != nil {
			return e
		}
		for i := range entries {
			entries[i].Path = strings.TrimPrefix(entries[i].Path, folderID+"/")
		}
		return ctx.Err()
	})
	return
}

func (d *Documents) Mkdir(actor, folderID, relative string) error {
	return d.catalog.withFolder(actor, folderID, true, func(_ FolderView) error {
		name, err := documentPath(folderID, relative, false)
		if err != nil {
			return err
		}
		return d.storage.Mkdir(name)
	})
}

func (d *Documents) Upload(ctx context.Context, actor, folderID, relative string, reader io.Reader) error {
	return d.catalog.withFolder(actor, folderID, true, func(_ FolderView) error {
		name, err := documentPath(folderID, relative, false)
		if err != nil {
			return err
		}
		return d.storage.UploadContext(ctx, name, reader)
	})
}

// Read keeps the folder grant stable until the caller's ordinary bounded
// streaming operation finishes. The file handle is never returned to callers.
func (d *Documents) Read(actor, folderID, relative string, consume func(*os.File) error) error {
	return d.catalog.withFolder(actor, folderID, false, func(_ FolderView) error {
		name, err := documentPath(folderID, relative, false)
		if err != nil {
			return err
		}
		file, err := d.storage.Download(name)
		if err != nil {
			return err
		}
		defer file.Close()
		return consume(file)
	})
}
