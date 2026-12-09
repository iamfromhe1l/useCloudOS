# OCI Store UI evidence

Fresh Chromium 156.0.8078.79 (Debian 13) captures from the
`b52b4bad22522b23f7f9eabf9e2e53b3acb0fc87` checkout using
`core/frontend/tests/store-oci-install.spec.ts` with
`USECLOUD_OCI_EVIDENCE` set and system Chromium selected in a temporary
Playwright configuration. The production UI and test thresholds were unchanged.
All 24 PNGs were newly captured and visually reviewed in this run.

The test uses synthetic HTTP fixtures for a headless OCI package, installation
and registry state, and removal. The failed fixture returns the generic
diagnostic “Application service failed to start”. No real containers, package
installations, or user data were involved.

## Capture matrix

Desktop is 1440 × 900; compact is 390 × 844. Each state is captured in light
and dark themes.

| State                  | Desktop light                                          | Desktop dark                                         | Compact light                                          | Compact dark                                         |
| ---------------------- | ------------------------------------------------------ | ---------------------------------------------------- | ------------------------------------------------------ | ---------------------------------------------------- |
| Store: running         | [desktop light](oci-running-desktop-light.png)         | [desktop dark](oci-running-desktop-dark.png)         | [compact light](oci-running-compact-light.png)         | [compact dark](oci-running-compact-dark.png)         |
| Store: failed          | [desktop light](oci-failed-desktop-light.png)          | [desktop dark](oci-failed-desktop-dark.png)          | [compact light](oci-failed-compact-light.png)          | [compact dark](oci-failed-compact-dark.png)          |
| Settings Apps: running | [desktop light](oci-managed-running-desktop-light.png) | [desktop dark](oci-managed-running-desktop-dark.png) | [compact light](oci-managed-running-compact-light.png) | [compact dark](oci-managed-running-compact-dark.png) |
| Settings Apps: failed  | [desktop light](oci-managed-failed-desktop-light.png)  | [desktop dark](oci-managed-failed-desktop-dark.png)  | [compact light](oci-managed-failed-compact-light.png)  | [compact dark](oci-managed-failed-compact-dark.png)  |
| Removal: running       | [desktop light](oci-remove-running-desktop-light.png)  | [desktop dark](oci-remove-running-desktop-dark.png)  | [compact light](oci-remove-running-compact-light.png)  | [compact dark](oci-remove-running-compact-dark.png)  |
| Removal: failed        | [desktop light](oci-remove-failed-desktop-light.png)   | [desktop dark](oci-remove-failed-desktop-dark.png)   | [compact light](oci-remove-failed-compact-light.png)   | [compact dark](oci-remove-failed-compact-dark.png)   |

## Verification

All eight browser scenarios passed, including the existing shell geometry,
WCAG axe assertions (no critical or serious violations in the scoped
application window/dialog), status text, absence of Open for headless/failed
apps, keyboard navigation to Settings Apps, removal dialog focus and Escape,
and confirmation without selecting permanent data deletion. The screenshots
show the status and management controls, and the unchecked deletion option.

Core frontend checks also passed: Prettier, ESLint/architecture, TypeScript,
25 Vitest tests, production build and unchanged bundle budgets. The existing
InstalledApplications unit test received a formatting-only correction. In
addition, 14 adjacent Store discovery, update/history and rollback-reconciliation
fixture scenarios passed in compact and desktop layouts. The update scenarios
use the existing non-OCI package fixture, not a real OCI update.

The fixtures do not establish real runtime health, publisher trust decisions,
or a real install/update/remove operation. This is visual and functional
evidence of the tested UI paths, not acceptance of the OCI runtime.

## Historical provenance

The previous 24 repository PNGs at `93da578a81f0c1d50755e9842a616c78f54df566`
remain available in Git history. This run replaces them with newly captured
screenshots, not with a copy of the earlier Library review archive. The
archive was unavailable due to HTTP 403 and was not reread or represented as
recovered. The prior local commit was not recovered.
