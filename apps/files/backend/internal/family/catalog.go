// Package family defines Files-owned family-folder metadata. Actor and member
// keys are confirmed, stable account-incarnation subjects, not login names.
package family

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"sort"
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
	ID               string            `json:"id"`
	Owner            string            `json:"owner"`
	Name             string            `json:"name"`
	Grants           map[string]Access `json:"grants"`
	OwnerGeneration  string            `json:"ownerGeneration"`
	GrantGenerations map[string]string `json:"grantGenerations"`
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
	// Current returns eligibility and its generation from one confirmed
	// member record, not independently cached values.
	Current(id string) (generation string, eligible bool, err error)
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

type catalogState struct {
	mu          sync.RWMutex
	repository  Repository
	state       Snapshot
	unavailable bool
}
type Catalog struct {
	*catalogState
	members Members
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
		if !validID(folder.ID) || seen[folder.ID] || folder.Owner == "" || folder.OwnerGeneration == "" || !validName(folder.Name) {
			return nil, ErrUnavailable
		}
		seen[folder.ID] = true
		if len(folder.GrantGenerations) != len(folder.Grants) {
			return nil, ErrUnavailable
		}
		for id, access := range folder.Grants {
			if id == "" || id == folder.Owner || !validAccess(access) || folder.GrantGenerations[id] == "" {
				return nil, ErrUnavailable
			}
		}
	}
	return &Catalog{catalogState: &catalogState{repository: repository, state: clone(state)}, members: members}, nil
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
		result.Folders[i].GrantGenerations = make(map[string]string, len(folder.GrantGenerations))
		for id, generation := range folder.GrantGenerations {
			result.Folders[i].GrantGenerations[id] = generation
		}
		for id, access := range folder.Grants {
			result.Folders[i].Grants[id] = access
		}
	}
	return result
}

func (c *Catalog) current(id string) (string, error) {
	if c.unavailable {
		return "", ErrUnavailable
	}
	if id == "" {
		return "", ErrDenied
	}
	generation, eligible, err := c.members.Current(id)
	if err != nil {
		return "", ErrUnavailable
	}
	if !eligible {
		return "", ErrDenied
	}
	if generation == "" {
		return "", ErrUnavailable
	}
	return generation, nil
}

func (c *Catalog) eligible(id string) error { _, err := c.current(id); return err }

func (c *Catalog) confirmedView(folder Folder, actor string) (FolderView, error) {
	generation, err := c.current(actor)
	if err != nil {
		return FolderView{}, err
	}
	// Ownership survives explicit re-enrollment of the same account
	// incarnation. Sharing remains bound to both membership generations.
	if folder.Owner != actor {
		if folder.GrantGenerations[actor] != generation {
			return FolderView{}, ErrDenied
		}
		ownerGeneration, err := c.current(folder.Owner)
		if err != nil {
			return FolderView{}, err
		}
		if ownerGeneration != folder.OwnerGeneration {
			return FolderView{}, ErrDenied
		}
	}
	result := view(folder, actor)
	if !result.Capabilities.View {
		return FolderView{}, ErrDenied
	}
	return result, nil
}

func capabilities(folder Folder, actor string) Capabilities {
	if folder.Owner == actor {
		// Permanent deletion is not implemented in this backend milestone.
		return Capabilities{View: true, Edit: true, Share: true}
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
		if folder.Owner != actor && !validAccess(folder.Grants[actor]) {
			continue
		}
		item, err := c.confirmedView(folder, actor)
		if errors.Is(err, ErrDenied) {
			continue
		}
		if err != nil {
			return Listing{}, err
		}
		if item.Owned {
			result.MyFolders = append(result.MyFolders, item)
		} else {
			result.SharedWithMe = append(result.SharedWithMe, item)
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
	return c.create(actor, name, nil)
}

func (c *Catalog) create(actor, name string, provision func(string) error) (FolderView, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	generation, err := c.current(actor)
	if err != nil {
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
	folder := Folder{ID: id, Owner: actor, Name: name, OwnerGeneration: generation, Grants: map[string]Access{}, GrantGenerations: map[string]string{}}
	if provision != nil {
		if err := provision(id); err != nil {
			return FolderView{}, ErrUnavailable
		}
	}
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
		if item, err := c.confirmedView(*folder, actor); err != nil || !item.Owned {
			if err != nil {
				return err
			}
			return ErrDenied
		}
		if revoke {
			delete(folder.Grants, member)
			delete(folder.GrantGenerations, member)
		} else {
			// Revocation of an inactive recipient remains possible;
			// new or changed grants require current eligibility.
			generation, err := c.current(member)
			if err != nil {
				return err
			}
			ownerGeneration, err := c.current(actor)
			if err != nil {
				return err
			}
			// A new explicit sharing decision starts a new outgoing grant
			// epoch. No other grant from the retired epoch may reactivate.
			if folder.OwnerGeneration != ownerGeneration {
				folder.Grants = map[string]Access{}
				folder.GrantGenerations = map[string]string{}
				folder.OwnerGeneration = ownerGeneration
			}
			folder.Grants[member] = access
			folder.GrantGenerations[member] = generation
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
			if _, err := c.confirmedView(folder, actor); err != nil {
				return nil, err
			}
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
		return c.confirmedView(folder, actor)
	}
	return FolderView{}, ErrDenied
}

// withFolder keeps metadata access stable for the duration of one operation.
// A subsequent operation observes the updated access. It is not a token.
func (c *Catalog) withFolder(actor, id string, edit bool, operation func(FolderView) error) error {
	c.mu.RLock()
	defer c.mu.RUnlock()
	if err := c.eligible(actor); err != nil {
		return err
	}
	for _, folder := range c.state.Folders {
		if folder.ID != id {
			continue
		}
		item, err := c.confirmedView(folder, actor)
		if err != nil {
			return err
		}
		if edit && !item.Capabilities.Edit {
			return ErrDenied
		}
		return operation(item)
	}
	return ErrDenied
}

type GrantView struct {
	Member string `json:"member"`
	Access Access `json:"access"`
	Active bool   `json:"active"`
}

// GrantStatus exposes retained grants to their confirmed owner, distinguishing
// a current sharing decision from an earlier membership generation.
func (c *Catalog) GrantStatus(actor, folderID string) ([]GrantView, error) {
	c.mu.RLock()
	defer c.mu.RUnlock()
	if err := c.eligible(actor); err != nil {
		return nil, err
	}
	for _, folder := range c.state.Folders {
		if folder.ID != folderID || folder.Owner != actor {
			continue
		}
		if _, err := c.confirmedView(folder, actor); err != nil {
			return nil, err
		}
		ownerGeneration, err := c.current(actor)
		if err != nil {
			return nil, err
		}
		result := []GrantView{}
		for member, access := range folder.Grants {
			generation, err := c.current(member)
			if err != nil && !errors.Is(err, ErrDenied) {
				return nil, err
			}
			result = append(result, GrantView{Member: member, Access: access, Active: ownerGeneration == folder.OwnerGeneration && err == nil && generation == folder.GrantGenerations[member]})
		}
		sort.Slice(result, func(i, j int) bool { return result[i].Member < result[j].Member })
		return result, nil
	}
	return nil, ErrDenied
}

// UnavailableMembers is the default for a catalog opened by the native
// service. The gateway handler supplies a confirmed request-scoped view;
// no operation may fall back to a local cached membership.
type UnavailableMembers struct{}

func (UnavailableMembers) Current(string) (string, bool, error) { return "", false, ErrUnavailable }
