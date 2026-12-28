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

// DataPlan is an immutable snapshot. Only the legacy profile populates
// owners for the existing private network reviewer.
type DataPlan struct {
	app, version string
	owners       DataOwners
	instance     Instance
	layout       dataLayout
	sources      [len(dataLayout{})]AreaID
	services     [8]string
}

// PlanData preserves the three-role release profile. Its frontend owns
// writable originals, not the new read-only media input.
func (c GroupCandidate) PlanData(owners DataOwners) (DataPlan, error) {
	if owners.Media != c.Runtime.Group.FrontendService {
		return DataPlan{}, errors.New("media requires the frontend service")
	}
	if owners.Media == owners.Postgres || owners.Media == owners.ModelCache || owners.Postgres == owners.ModelCache {
		return DataPlan{}, errors.New("data roles require distinct owners")
	}
	p, err := c.planData([]DataRequirement{
		{owners.Media, Data, "/data", ReadWrite},
		{owners.Postgres, Data, "/var/lib/postgresql/data", ReadWrite},
		{owners.ModelCache, Cache, "/cache", ReadWrite},
	})
	if err != nil {
		return DataPlan{}, err
	}
	p.owners = owners
	return p, nil
}

// Target is the legacy single-target view only. Never project away access
// mode or silently pick one of several managed targets.
func (p DataPlan) Target(service string) (string, bool) {
	if p.instance != (Instance{}) || service == "" {
		return "", false
	}
	for _, r := range p.layout {
		if r.Service == service {
			return r.Target, true
		}
	}
	return "", false
}

// DataIdentity retains the entire mapping across versions. A different
// installation generation or access mode requires separate review.
type DataIdentity struct {
	root       string
	generation [16]byte
	layout     dataLayout
	sources    [len(dataLayout{})]AreaID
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
		if p.instance != (Instance{}) && app.Digest != p.instance.Digest {
			return DataIdentity{}, errors.New("group package changed")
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
	return DataIdentity{root: expected, generation: p.instance.Generation, layout: p.layout, sources: p.sources}, nil
}
