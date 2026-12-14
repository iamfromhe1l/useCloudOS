package system

import "usecloudos/backend/internal/buildinfo"

// CoreUpdatePlan is an informational plan. Target is null until a supported
// trusted Core release provider and its applicability policy exist. It is
// neither an APT candidate nor an application update.
type CoreUpdatePlan struct {
	Running       buildinfo.Info             `json:"running"`
	Target        *buildinfo.PackageIdentity `json:"target"`
	Status        string                     `json:"status"`
	Applicability string                     `json:"applicability"`
	Compatibility string                     `json:"compatibility"`
	Restart       CoreRestartRequirement     `json:"restart"`
	Blocker       CoreUpdateBlocker          `json:"blocker"`
	Steps         []CoreUpdateStep           `json:"steps"`
}

type CoreRestartRequirement struct {
	RequiredAfterInstall bool   `json:"required_after_install"`
	Pending              string `json:"pending"`
}

type CoreUpdateBlocker struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

type CoreUpdateStep struct {
	ID          string `json:"id"`
	Description string `json:"description"`
	Status      string `json:"status"`
}

// PlanCoreUpdate currently has no trusted release input. Local fixture package
// identities, the app catalog, and host package information cannot supply it.
// The checklist describes future prerequisites and operator actions only.
func PlanCoreUpdate(running buildinfo.Info) CoreUpdatePlan {
	return CoreUpdatePlan{
		Running:       running,
		Status:        "unavailable",
		Applicability: "unknown",
		Compatibility: "unknown",
		Restart:       CoreRestartRequirement{RequiredAfterInstall: true, Pending: "unknown"},
		Blocker: CoreUpdateBlocker{
			Code:    "TRUSTED_CORE_CHANNEL_UNAVAILABLE",
			Message: "No supported trusted Core release channel is configured. A target and its applicability cannot be confirmed.",
		},
		Steps: []CoreUpdateStep{
			{ID: "verify-target", Description: "Confirm a trusted Core artifact and exact target build through a supported release policy.", Status: "blocked"},
			{ID: "check-compatibility", Description: "Confirm the deployment, architecture, installed package, database schema and application compatibility.", Status: "blocked"},
			{ID: "prepare-recovery", Description: "Confirm a verified recovery path and appropriate backup before changing the installation.", Status: "blocked"},
			{ID: "install-core", Description: "An operator separately installs the approved Core artifact using the supported deployment procedure.", Status: "blocked"},
			{ID: "restart-core", Description: "An operator explicitly restarts Core after a successful installation.", Status: "blocked"},
			{ID: "verify-running-build", Description: "Confirm health, the exact running target build and persistence of data after restart.", Status: "blocked"},
		},
	}
}
