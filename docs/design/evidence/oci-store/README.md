# OCI Store UI evidence

Fresh Chromium 156.0.8078.79 (Debian 13) captures from the
`b52b4bad22522b23f7f9eabf9e2e53b3acb0fc87` checkout using
`core/frontend/tests/store-oci-install.spec.ts` with
`USECLOUD_OCI_EVIDENCE` set and system Chromium selected in a temporary
Playwright configuration. The production UI and test thresholds were unchanged.
The first 24 PNGs were captured and visually reviewed in that run.
A subsequent run on base `f380d9e1bbf7ad0ba9ba618eee0ea3672f55f062` with the
added lifecycle and OCI-specific update scenarios (now in
`store-oci-management.spec.ts`) produced 32 additional captures, all visually
reviewed. The original 24 were retained; the 56 repository PNGs were browser evidence, not rendered mockups.
After independent review of base `706a4fa581d1496f9ffaa85e4242a0a29f1f003e`,
four lifecycle-error screenshots were replaced and four unconfirmed-state
screenshots added with the corrected UI and synthetic HTTP fixtures. All eight
changed PNGs were visually reviewed. The matrix now contains 60 PNGs.

The tests use synthetic HTTP fixtures for a headless OCI package, installation
and registry state, lifecycle actions, update review and removal. The failed
fixture returns the generic diagnostic “Application service failed to start”. No real containers, package
installations, or user data were involved.

## Capture matrix

Desktop is 1440 × 900; compact is 390 × 844. Each state is captured in light
and dark themes.

| State                  | Desktop light                                                | Desktop dark                                               | Compact light                                                | Compact dark                                               |
| ---------------------- | ------------------------------------------------------------ | ---------------------------------------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------- |
| Store: running         | [desktop light](oci-running-desktop-light.png)               | [desktop dark](oci-running-desktop-dark.png)               | [compact light](oci-running-compact-light.png)               | [compact dark](oci-running-compact-dark.png)               |
| Store: failed          | [desktop light](oci-failed-desktop-light.png)                | [desktop dark](oci-failed-desktop-dark.png)                | [compact light](oci-failed-compact-light.png)                | [compact dark](oci-failed-compact-dark.png)                |
| Settings Apps: running | [desktop light](oci-managed-running-desktop-light.png)       | [desktop dark](oci-managed-running-desktop-dark.png)       | [compact light](oci-managed-running-compact-light.png)       | [compact dark](oci-managed-running-compact-dark.png)       |
| Settings Apps: failed  | [desktop light](oci-managed-failed-desktop-light.png)        | [desktop dark](oci-managed-failed-desktop-dark.png)        | [compact light](oci-managed-failed-compact-light.png)        | [compact dark](oci-managed-failed-compact-dark.png)        |
| Removal: running       | [desktop light](oci-remove-running-desktop-light.png)        | [desktop dark](oci-remove-running-desktop-dark.png)        | [compact light](oci-remove-running-compact-light.png)        | [compact dark](oci-remove-running-compact-dark.png)        |
| Removal: failed        | [desktop light](oci-remove-failed-desktop-light.png)         | [desktop dark](oci-remove-failed-desktop-dark.png)         | [compact light](oci-remove-failed-compact-light.png)         | [compact dark](oci-remove-failed-compact-dark.png)         |
| Lifecycle: stopped     | [desktop light](oci-lifecycle-stopped-desktop-light.png)     | [desktop dark](oci-lifecycle-stopped-desktop-dark.png)     | [compact light](oci-lifecycle-stopped-compact-light.png)     | [compact dark](oci-lifecycle-stopped-compact-dark.png)     |
| Lifecycle: pending     | [desktop light](oci-lifecycle-pending-desktop-light.png)     | [desktop dark](oci-lifecycle-pending-desktop-dark.png)     | [compact light](oci-lifecycle-pending-compact-light.png)     | [compact dark](oci-lifecycle-pending-compact-dark.png)     |
| Lifecycle: running     | [desktop light](oci-lifecycle-running-desktop-light.png)     | [desktop dark](oci-lifecycle-running-desktop-dark.png)     | [compact light](oci-lifecycle-running-compact-light.png)     | [compact dark](oci-lifecycle-running-compact-dark.png)     |
| Lifecycle: error       | [desktop light](oci-lifecycle-error-desktop-light.png)       | [desktop dark](oci-lifecycle-error-desktop-dark.png)       | [compact light](oci-lifecycle-error-compact-light.png)       | [compact dark](oci-lifecycle-error-compact-dark.png)       |
| Lifecycle: unconfirmed | [desktop light](oci-lifecycle-unconfirmed-desktop-light.png) | [desktop dark](oci-lifecycle-unconfirmed-desktop-dark.png) | [compact light](oci-lifecycle-unconfirmed-compact-light.png) | [compact dark](oci-lifecycle-unconfirmed-compact-dark.png) |
| Update: review         | [desktop light](oci-update-review-desktop-light.png)         | [desktop dark](oci-update-review-desktop-dark.png)         | [compact light](oci-update-review-compact-light.png)         | [compact dark](oci-update-review-compact-dark.png)         |
| Update: rejected       | [desktop light](oci-update-rejected-desktop-light.png)       | [desktop dark](oci-update-rejected-desktop-dark.png)       | [compact light](oci-update-rejected-compact-light.png)       | [compact dark](oci-update-rejected-compact-dark.png)       |
| Update: pending        | [desktop light](oci-update-pending-desktop-light.png)        | [desktop dark](oci-update-pending-desktop-dark.png)        | [compact light](oci-update-pending-compact-light.png)        | [compact dark](oci-update-pending-compact-dark.png)        |
| Update: success        | [desktop light](oci-update-success-desktop-light.png)        | [desktop dark](oci-update-success-desktop-dark.png)        | [compact light](oci-update-success-compact-light.png)        | [compact dark](oci-update-success-compact-dark.png)        |

## Verification

All eight original browser scenarios passed again, including the existing shell geometry,
WCAG axe assertions (no critical or serious violations in the scoped
application window/dialog), status text, absence of Open for headless/failed
apps, keyboard navigation to Settings Apps, removal dialog focus and Escape,
and confirmation without selecting permanent data deletion. The screenshots
show the status and management controls, and the unchecked deletion option.

All eight additional browser scenarios passed, covering these behaviors in both themes
and viewport sizes:

- Start from stopped, disable management controls while Start is pending,
  read running from the refreshed registry, Stop, Restart and report a
  rejected restart with refreshed failed state and Start instead of Stop.
- Review an OCI package upgrade (1.0.0 → 2.0.0), explicitly display new access,
  cancel without submission, show a rejected update without changing the
  installed version, require re-review, display pending, confirm success
  against registry readback, and navigate to the new version in Settings.
- Scoped axe checks use the same WCAG tags and critical/serious threshold
  for representative lifecycle and update dialog states.

After review, the ordinary dialog defaults/reset unit test verifies that
dismissing a dialog clears temporary choices without submitting any removal.
The lifecycle error fixture now reads the authoritative failed state after the
operation error; the separate unconfirmed-state fixture shows an explicit
registry-read error without stale lifecycle controls. The full scoped browser
suite passed (20 OCI and 14 adjacent Store scenarios).

Core frontend checks also passed: Prettier, ESLint/architecture, TypeScript,
28 Vitest tests, production build, Storybook and unchanged bundle budgets.
The adjacent Store discovery, update/history and rollback-reconciliation
fixture scenarios passed in compact and desktop layouts. Those adjacent
update scenarios use the existing non-OCI package fixture; the OCI-specific
scenarios use only synthetic HTTP responses as well.

The fixtures do not establish real runtime health, publisher trust decisions,
or a real install/update/remove operation. This is visual and functional
evidence of the tested UI paths, not acceptance of the OCI runtime.

## Historical provenance

The previous 24 repository PNGs at `93da578a81f0c1d50755e9842a616c78f54df566`
remain available in Git history. This run replaces them with newly captured
screenshots, not with a copy of the earlier Library review archive. The
archive was unavailable due to HTTP 403 and was not reread or represented as
recovered. The prior local commit was not recovered.
