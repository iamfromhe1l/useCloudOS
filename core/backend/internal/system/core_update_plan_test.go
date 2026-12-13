package system

import (
	"testing"
	"usecloudos/backend/internal/buildinfo"
)

func TestCoreUpdatePlanWithoutTrustedChannel(t *testing.T) {
	for _, running := range []buildinfo.Info{
		{Version: "0.4.0", Commit: "299a433e11d5", BuildTime: "unknown"},
		{Version: "dev", Commit: "unknown", BuildTime: "unknown"},
	} {
		plan := PlanCoreUpdate(running)
		if plan.Running != running || plan.Target != nil || plan.Status != "unavailable" {
			t.Fatal("running build or unavailable target contract changed")
		}
		if plan.Applicability != "unknown" || plan.Compatibility != "unknown" || plan.Restart.Pending != "unknown" || !plan.Restart.RequiredAfterInstall {
			t.Fatal("plan claims unsupported compatibility, applicability or restart state")
		}
		if plan.Blocker.Code != "TRUSTED_CORE_CHANNEL_UNAVAILABLE" || plan.Blocker.Message == "" {
			t.Fatal("missing explanation for unavailable target")
		}
		ids := []string{"verify-target", "check-compatibility", "prepare-recovery", "install-core", "restart-core", "verify-running-build"}
		if len(plan.Steps) != len(ids) {
			t.Fatal("unexpected checklist")
		}
		for i, step := range plan.Steps {
			if step.ID != ids[i] || step.Status != "blocked" || step.Description == "" {
				t.Fatalf("invalid checklist step %d", i)
			}
		}
	}
}
