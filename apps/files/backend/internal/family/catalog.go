// Package family defines Files-owned family-folder metadata. It is not wired
// to the service or gateway; a trusted Core member source and durable private
// repository are required before enabling the runtime.
package family

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"strings"
	"sync"
	"unicode"
	"unicode/utf8"
)

type Access string

const (
	View Access = "view"
	Edit Access = "edit"
)

var (
	ErrUnavailable = errors.New("family catalog unavailable")
	ErrInvalid     = errors.New("invalid family folder or member")
	ErrDenied      = errors.New("family folder access denied")
)

type Folder struct {
	ID     string            `json:"id"`
	Owner  string            `json:"owner"`
	Name   string            `json:"name"`
	Grants map[string]Access `json:"grants"`
}

type Snapshot struct {
	Folders []Folder `json:"folders"`
}

// Repository belongs to Files. Save must atomically replace the snapshot.
// On an error the catalog is unconfirmed until reopened, because durability
// can be uncertain. Load must distinguish unavailable from empty.
type Repository interface {
	Load() (Snapshot, error)
	Save(Snapshot) error
}

// Members is a trusted, current Core identity source supplied by integration.
// It is not a browser field, a locally asserted role, or a user database.
type Members interface {
	Eligible(id string) (bool, error)
}

type Capabilities struct {
	View   bool `json:"view"`
	Edit   bool `json:"edit"`
	Share  bool `json:"share"`
	Delete bool `json:"delete"`
}

type FolderView struct {
	ID           string       `json:"id"`
	Name         string       `json:"name"`
	Owned        bool         `json:"owned"`
	Capabilities Capabilities `json:"capabilities"`
}

type Listing struct {
	MyFolders    []FolderView `json:"myFolders"`
	SharedWithMe []FolderView `json:"sharedWithMe"`
}

type Catalog struct {
	mu          sync.RWMutex
	repository  Repository
	members     Members
	state       Snapshot
	unavailable bool
}

func New(repository Repository, members Members) (*Catalog, error) {
	if repository == nil || members == nil {
		return nil, ErrUnavailable
	}
	state, err := repository.Load()
	if err != nil {
		return nil, ErrUnavailable
	}
	seen := map[string]bool{}
	for _, folder := range state.Folders {
		if !validID(folder.ID) || seen[folder.ID] || folder.Owner == "" || !validName(folder.Name) {
			return nil, ErrUnavailable
		}
		seen[folder.ID] = true
		for id, access := range folder.Grants {
			if id == "" || id == folder.Owner || !validAccess(access) {
				return nil, ErrUnavailable
			}
		}
	}
	return &Catalog{repository: repository, members: members, state: clone(state)}, nil
}

func validID(id string) bool {
	decoded, err := hex.DecodeString(id)
	return err == nil && len(decoded) == 16 && id == hex.EncodeToString(decoded)
}

func validName(name string) bool {
	return name != "" && len(name) <= 255 && strings.TrimSpace(name) == name &&
		utf8.ValidString(name) && !strings.ContainsFunc(name, unicode.IsControl)
}

func validAccess(access Access) bool { return access == View || access == Edit }

func clone(state Snapshot) Snapshot {
	result := Snapshot{Folders: make([]Folder, len(state.Folders))}
	for i, folder := range state.Folders {
		result.Folders[i] = folder
		result.Folders[i].Grants = make(map[string]Access, len(folder.Grants))
		for id, access := range folder.Grants {
			result.Folders[i].Grants[id] = access
		}
	}
	return result
}

func (c *Catalog) eligible(id string) error {
	if c.unavailable {
		return ErrUnavailable
	}
	if id == "" {
		return ErrDenied
	}
	eligible, err := c.members.Eligible(id)
	if err != nil {
		return ErrUnavailable
	}
	if !eligible {
		return ErrDenied
	}
	return nil
}

func capabilities(folder Folder, actor string) Capabilities {
	if folder.Owner == actor {
		return Capabilities{View: true, Edit: true, Share: true, Delete: true}
	}
	switch folder.Grants[actor] {
	case View:
		return Capabilities{View: true}
	case Edit:
		// V1 deliberately reserves permanent deletion and onward sharing
		// for the owner. Ordinary edits do not imply either capability.
		return Capabilities{View: true, Edit: true}
	default:
		return Capabilities{}
	}
}

func view(folder Folder, actor string) FolderView {
	return FolderView{ID: folder.ID, Name: folder.Name, Owned: folder.Owner == actor, Capabilities: capabilities(folder, actor)}
}

func (c *Catalog) List(actor string) (Listing, error) {
	c.mu.RLock()
	defer c.mu.RUnlock()
	if err := c.eligible(actor); err != nil {
		return Listing{}, err
	}
	result := Listing{MyFolders: []FolderView{}, SharedWithMe: []FolderView{}}
	for _, folder := range c.state.Folders {
		item := view(folder, actor)
		if item.Owned {
			result.MyFolders = append(result.MyFolders, item)
		} else if item.Capabilities.View {
			// Retain the metadata when an owner is no longer eligible,
			// but do not present a private folder as available.
			eligible, err := c.members.Eligible(folder.Owner)
			if err != nil {
				return Listing{}, ErrUnavailable
			}
			if eligible {
				result.SharedWithMe = append(result.SharedWithMe, item)
			}
		}
	}
	return result, nil
}

func (c *Catalog) save(next Snapshot) error {
	// Isolate repository and caller copies from the committed state.
	if err := c.repository.Save(clone(next)); err != nil {
		c.unavailable = true
		return ErrUnavailable
	}
	c.state = next
	return nil
}

func (c *Catalog) Create(actor, name string) (FolderView, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if err := c.eligible(actor); err != nil {
		return FolderView{}, err
	}
	if !validName(name) {
		return FolderView{}, ErrInvalid
	}
	var random [16]byte
	if _, err := rand.Read(random[:]); err != nil {
		return FolderView{}, ErrUnavailable
	}
	id := hex.EncodeToString(random[:])
	for _, folder := range c.state.Folders {
		if folder.ID == id {
			return FolderView{}, ErrUnavailable
		}
	}
	folder := Folder{ID: id, Owner: actor, Name: name, Grants: map[string]Access{}}
	next := clone(c.state)
	next.Folders = append(next.Folders, folder)
	if err := c.save(next); err != nil {
		return FolderView{}, err
	}
	return view(folder, actor), nil
}

func (c *Catalog) SetGrant(actor, folderID, member string, access Access) error {
	if !validAccess(access) || member == actor {
		return ErrInvalid
	}
	return c.changeGrant(actor, folderID, member, access, false)
}

func (c *Catalog) Revoke(actor, folderID, member string) error {
	return c.changeGrant(actor, folderID, member, "", true)
}

func (c *Catalog) changeGrant(actor, folderID, member string, access Access, revoke bool) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	if err := c.eligible(actor); err != nil {
		return err
	}
	if member == "" {
		return ErrInvalid
	}
	next := clone(c.state)
	for i := range next.Folders {
		folder := &next.Folders[i]
		if folder.ID != folderID {
			continue
		}
		if folder.Owner != actor {
			return ErrDenied
		}
		if revoke {
			delete(folder.Grants, member)
		} else {
			// Revocation of an inactive recipient remains possible;
			// new or changed grants require current eligibility.
			if err := c.eligible(member); err != nil {
				return err
			}
			folder.Grants[member] = access
		}
		return c.save(next)
	}
	return ErrDenied
}

// Grants returns only the owner-visible grants for a folder. It deliberately
// retains inactive recipient IDs for explicit revocation, not authorization.
func (c *Catalog) Grants(actor, folderID string) (map[string]Access, error) {
	c.mu.RLock()
	defer c.mu.RUnlock()
	if err := c.eligible(actor); err != nil {
		return nil, err
	}
	for _, folder := range c.state.Folders {
		if folder.ID == folderID && folder.Owner == actor {
			result := make(map[string]Access, len(folder.Grants))
			for id, access := range folder.Grants {
				result[id] = access
			}
			return result, nil
		}
	}
	return nil, ErrDenied
}

// Get returns current domain capabilities for one folder, without exposing
// other members' metadata. Future file-operation integration must consult
// current access within its own operation lifetime; this view alone is not
// an authorization token.
func (c *Catalog) Get(actor, folderID string) (FolderView, error) {
	c.mu.RLock()
	defer c.mu.RUnlock()
	if err := c.eligible(actor); err != nil {
		return FolderView{}, err
	}
	for _, folder := range c.state.Folders {
		if folder.ID != folderID {
			continue
		}
		result := view(folder, actor)
		if !result.Capabilities.View {
			return FolderView{}, ErrDenied
		}
		if !result.Owned {
			if err := c.eligible(folder.Owner); err != nil {
				return FolderView{}, err
			}
		}
		return result, nil
	}
	return FolderView{}, ErrDenied
}
