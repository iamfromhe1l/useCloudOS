package system

import (
	"time"

	"usecloudos/backend/internal/buildinfo"
)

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
	plan, _ := PlanCoreUpdateWithEvidence(running, nil, nil, time.Time{}, nil)
	return plan
}

// PlanCoreUpdateWithEvidence projects a proposal or its fresh confirmation
// onto the existing read-only checklist. The caller supplies trusted internal
// inputs only. No HTTP request can select a provider or submit a proposal.
func PlanCoreUpdateWithEvidence(running buildinfo.Info, source CorePreparationSource, raw []byte, now time.Time, reviewed *CorePreparation) (CoreUpdatePlan, CorePreparation) {
	var p CorePreparation
	if reviewed == nil {
		p = PrepareCoreUpdate(source, raw, now, running)
	} else {
		p = ConfirmCorePreparation(*reviewed, source, raw, now, running)
	}
	plan := CoreUpdatePlan{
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
	if p.Channel == CoreUpdateChannelSnapshotMissing {
		return plan, p
	}
	if p.Blocker != "" {
		plan.Blocker = CoreUpdateBlocker{Code: p.Blocker, Message: "Core update preparation could not be confirmed."}
		return plan, p
	}
	target := p.Candidate
	plan.Target = &target
	plan.Status = "review-required"
	plan.Blocker = CoreUpdateBlocker{Code: "REVIEW_REQUIRED", Message: "Review the exact Core proposal and check fresh evidence."}
	if p.Confirmed {
		plan.Status = "prepared"
		plan.Applicability = "applicable"
		plan.Compatibility = "compatible"
		plan.Blocker = CoreUpdateBlocker{Code: "INSTALLATION_UNAVAILABLE", Message: "Preparation is confirmed. Installation is not supported."}
		for i, step := range plan.Steps {
			switch step.ID {
			case "verify-target", "check-compatibility", "prepare-recovery":
				plan.Steps[i].Status = "confirmed"
			}
		}
	}
	return plan, p
}
