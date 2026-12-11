//go:build linux

package family

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"io"
	"os"
	"path/filepath"

	"golang.org/x/sys/unix"
)

const (
	metadataName = "family-catalog.json"
	maxMetadata  = 4 << 20
)

type storedSnapshot struct {
	Version  int      `json:"version"`
	Snapshot Snapshot `json:"snapshot"`
}

// FileRepository is an internal adapter for a separately provisioned, private
// metadata directory. Never supply a Shared storage or client-controlled root.
// It has a single Catalog writer and is not yet connected to Files startup.
type FileRepository struct {
	root      *os.File
	directory string
}

func OpenFileRepository(directory string) (*FileRepository, error) {
	if !filepath.IsAbs(directory) || filepath.Clean(directory) != directory || directory == "/" {
		return nil, ErrUnavailable
	}
	fd, err := unix.Open(directory, unix.O_RDONLY|unix.O_DIRECTORY|unix.O_NOFOLLOW|unix.O_CLOEXEC, 0)
	if err != nil {
		return nil, ErrUnavailable
	}
	root := os.NewFile(uintptr(fd), "family metadata")
	var stat unix.Stat_t
	if err := unix.Fstat(fd, &stat); err != nil || stat.Uid != uint32(os.Geteuid()) || stat.Mode&0077 != 0 {
		root.Close()
		return nil, ErrUnavailable
	}
	return &FileRepository{root: root, directory: directory}, nil
}

func (r *FileRepository) Close() error { return r.root.Close() }

func (r *FileRepository) open(name string, flags int, mode uint64) (*os.File, error) {
	fd, err := unix.Openat2(int(r.root.Fd()), name, &unix.OpenHow{
		Flags:   uint64(flags | unix.O_CLOEXEC | unix.O_NOFOLLOW | unix.O_NONBLOCK),
		Mode:    mode,
		Resolve: unix.RESOLVE_BENEATH | unix.RESOLVE_NO_SYMLINKS | unix.RESOLVE_NO_XDEV,
	})
	if err != nil {
		return nil, ErrUnavailable
	}
	f := os.NewFile(uintptr(fd), "family metadata file")
	var stat unix.Stat_t
	if err := unix.Fstat(fd, &stat); err != nil || stat.Uid != uint32(os.Geteuid()) || stat.Mode&unix.S_IFMT != unix.S_IFREG || stat.Mode&0077 != 0 {
		f.Close()
		return nil, ErrUnavailable
	}
	return f, nil
}

// Initialize is explicit and will never replace an existing catalog. Missing
// metadata on ordinary startup is unavailable, not silently an empty space.
func (r *FileRepository) Initialize() error {
	return r.write(Snapshot{Folders: []Folder{}}, unix.RENAME_NOREPLACE)
}

func (r *FileRepository) Load() (Snapshot, error) {
	f, err := r.open(metadataName, unix.O_RDONLY, 0)
	if err != nil {
		return Snapshot{}, err
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil || info.Size() > maxMetadata {
		return Snapshot{}, ErrUnavailable
	}
	decoder := json.NewDecoder(io.LimitReader(f, maxMetadata+1))
	decoder.DisallowUnknownFields()
	var stored storedSnapshot
	if decoder.Decode(&stored) != nil || decoder.Decode(new(any)) != io.EOF || stored.Version != 3 || stored.Snapshot.Folders == nil {
		return Snapshot{}, ErrUnavailable
	}
	return stored.Snapshot, nil
}

func (r *FileRepository) Save(snapshot Snapshot) error {
	// Ordinary saving is not initialization. A missing or unreadable
	// catalog is not silently recreated.
	if _, err := r.Load(); err != nil {
		return err
	}
	return r.write(snapshot, 0)
}

func (r *FileRepository) write(snapshot Snapshot, renameFlags uint) error {
	data, err := json.Marshal(storedSnapshot{Version: 3, Snapshot: snapshot})
	if err != nil || len(data) > maxMetadata || snapshot.Folders == nil {
		return ErrUnavailable
	}
	var nonce [16]byte
	if _, err := rand.Read(nonce[:]); err != nil {
		return ErrUnavailable
	}
	temp := ".family-" + hex.EncodeToString(nonce[:])
	f, err := r.open(temp, unix.O_WRONLY|unix.O_CREAT|unix.O_EXCL, 0600)
	if err != nil {
		return err
	}
	defer unix.Unlinkat(int(r.root.Fd()), temp, 0)
	_, writeErr := f.Write(data)
	syncErr := f.Sync()
	closeErr := f.Close()
	if writeErr != nil || syncErr != nil || closeErr != nil {
		return ErrUnavailable
	}
	if err := unix.Renameat2(int(r.root.Fd()), temp, int(r.root.Fd()), metadataName, renameFlags); err != nil {
		return ErrUnavailable
	}
	// Confirm directory durability after atomic publication. A failure after
	// publication remains unconfirmed, and Catalog refuses further use.
	if err := r.root.Sync(); err != nil {
		return ErrUnavailable
	}
	return nil
}
