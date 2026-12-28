package groupcandidate

import (
	"errors"
	"path/filepath"
	"strings"

	"usecloudos/backend/internal/registry"
)

// DataOwners is the reviewed service mapping for a three-volume release.
// No YAML extension, host path, mount option or grant is accepted here.
type DataOwners struct {
	Media, Postgres, ModelCache string
}

// DataPlan is a value snapshot. Stable identity is (app ID, service ID),
// independent of version, process state, container ID and data contents.
type DataPlan struct {
	app, version string
	owners       DataOwners
}

// PlanData checks the entire declaration again, including storage.app-data.
// Every persistent service must own exactly one role and no other service
// may receive an area. This profile requires the media owner to be the UI.
func (c GroupCandidate) PlanData(owners DataOwners) (DataPlan, error) {
	if _, err := c.Plan(); err != nil {
		return DataPlan{}, err
	}
	if owners.Media != c.Runtime.Group.FrontendService {
		return DataPlan{}, errors.New("media requires the frontend service")
	}
	pending := map[string]bool{owners.Media: true, owners.Postgres: true, owners.ModelCache: true}
	if len(pending) != 3 {
		return DataPlan{}, errors.New("data roles require distinct owners")
	}
	for _, service := range c.Runtime.Group.Services {
		if service.PersistentData != pending[service.ID] {
			return DataPlan{}, errors.New("persistent service and data role mismatch")
		}
		delete(pending, service.ID)
	}
	if len(pending) != 0 {
		return DataPlan{}, errors.New("missing data owner")
	}
	return DataPlan{app: c.Metadata.ID, version: c.Metadata.Version, owners: owners}, nil
}

// Target reports a container-side requirement only. It returns no host source.
// A service without a role (including a dependency) receives no data target.
func (p DataPlan) Target(service string) (string, bool) {
	if p.app == "" || service == "" {
		return "", false
	}
	switch service {
	case p.owners.Media:
		return "/data", true
	case p.owners.Postgres:
		return "/var/lib/postgresql/data", true
	case p.owners.ModelCache:
		return "/cache", true
	}
	return "", false
}

// DataIdentity records the three logical owners at a single app root.
// It contains no grants and cannot be converted to a mount request.
type DataIdentity struct {
	root   string
	owners DataOwners
}

// CheckContinuity compares retained ownership only. A version change alone
// never selects new data. This does not attest to schema compatibility or
// authorize an update, migration or automatic recovery.
func (d DataIdentity) CheckContinuity(next DataIdentity) error {
	if d.root == "" || d != next {
		return errors.New("data ownership change requires separate migration review")
	}
	return nil
}

// DataRoots describes platform configuration, never package input. Local
// means the whole proposed app-data tree is known to be local. Unknown is
// false. An empty Family requires independent confirmation of disablement.
type DataRoots struct {
	AppData, Shared, Family       string
	Local, FamilyVerifiedDisabled bool
}

func canonicalRoot(s string) bool {
	return filepath.IsAbs(s) && filepath.Clean(s) == s && s != "/" && !strings.ContainsAny(s, "\x00\r\n\\")
}

func overlaps(a, b string) bool {
	return a == b || strings.HasPrefix(a, b+"/") || strings.HasPrefix(b, a+"/")
}

// CheckPlacement rejects contradictions in a supplied complete registry
// snapshot. The result is lexical only. Never use it to authorize filesystem
// access: symlinks, aliases, mount boundaries and ownership require separate
// checks at use time. There is no filesystem or Engine interaction here.
func (p DataPlan) CheckPlacement(roots DataRoots, apps []registry.Application) (DataIdentity, error) {
	return p.checkPlacement(roots, apps, false)
}

// CheckRetained permits an empty grant set only to compare previously
// retained ownership during explicit shutdown. It cannot issue an identity.
func (p DataPlan) CheckRetained(roots DataRoots, apps []registry.Application, retained DataIdentity) error {
	current, err := p.checkPlacement(roots, apps, true)
	if err != nil {
		return err
	}
	return retained.CheckContinuity(current)
}

func (p DataPlan) checkPlacement(roots DataRoots, apps []registry.Application, shutdown bool) (DataIdentity, error) {
	if (roots.Family == "") != roots.FamilyVerifiedDisabled {
		return DataIdentity{}, errors.New("unknown or contradictory Family configuration")
	}
	if p.app == "" || !canonicalRoot(roots.AppData) || !canonicalRoot(roots.Shared) || !roots.Local {
		return DataIdentity{}, errors.New("local app data and configured shared root required")
	}
	for _, reserved := range []string{roots.Shared, roots.Family} {
		if reserved != "" && (!canonicalRoot(reserved) || overlaps(roots.AppData, reserved)) {
			return DataIdentity{}, errors.New("app data and reserved roots must be disjoint")
		}
	}
	expected := filepath.Join(roots.AppData, p.app)
	found := false
	for _, app := range apps {
		if !canonicalRoot(app.DataPath) {
			return DataIdentity{}, errors.New("invalid registry data path")
		}
		if app.Manifest.Metadata.ID != p.app {
			if overlaps(expected, app.DataPath) {
				return DataIdentity{}, errors.New("another application overlaps the data root")
			}
			continue
		}
		if found || app.Manifest.Metadata.Version != p.version || app.Manifest.Runtime.Type != GroupCandidateType || app.DataPath != expected {
			return DataIdentity{}, errors.New("ambiguous or mismatched group identity")
		}
		granted := app.Has("storage.app-data") && len(app.Grants) == 1
		revokedShutdown := shutdown && len(app.Grants) == 0
		if len(app.Manifest.Permissions) != 1 || app.Manifest.Permissions[0] != "storage.app-data" || (!granted && !revokedShutdown) {
			return DataIdentity{}, errors.New("only the existing app-data grant is permitted")
		}
		found = true
	}
	if !found {
		return DataIdentity{}, errors.New("group registration unavailable")
	}
	return DataIdentity{root: expected, owners: p.owners}, nil
}
