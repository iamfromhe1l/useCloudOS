# Setup plan (UC-111): actual Store browser evidence

Synthetic catalog and installed-app registry fixtures. Nothing is installed,
removed, applied or granted. The captures show the ordinary Store entry point.
Compact is 390 × 844 and desktop is 1440 × 900; lower content scrolls.

| State | Compact light | Compact dark | Desktop light | Desktop dark |
| --- | --- | --- | --- | --- |
| chooser | [PNG](chooser-compact-light.png) | [PNG](chooser-compact-dark.png) | [PNG](chooser-desktop-light.png) | [PNG](chooser-desktop-dark.png) |
| family-choices | [PNG](family-choices-compact-light.png) | [PNG](family-choices-compact-dark.png) | [PNG](family-choices-desktop-light.png) | [PNG](family-choices-desktop-dark.png) |
| plan-overview | [PNG](plan-overview-compact-light.png) | [PNG](plan-overview-compact-dark.png) | [PNG](plan-overview-desktop-light.png) | [PNG](plan-overview-desktop-dark.png) |
| plan-files | [PNG](plan-files-compact-light.png) | [PNG](plan-files-compact-dark.png) | [PNG](plan-files-desktop-light.png) | [PNG](plan-files-desktop-dark.png) |
| plan-containers | [PNG](plan-containers-compact-light.png) | [PNG](plan-containers-compact-dark.png) | [PNG](plan-containers-desktop-light.png) | [PNG](plan-containers-desktop-dark.png) |
| package-detail | [PNG](package-detail-compact-light.png) | [PNG](package-detail-compact-dark.png) | [PNG](package-detail-desktop-light.png) | [PNG](package-detail-desktop-dark.png) |
| empty-plan | [PNG](empty-plan-compact-light.png) | [PNG](empty-plan-compact-dark.png) | [PNG](empty-plan-desktop-light.png) | [PNG](empty-plan-desktop-dark.png) |
| unknown-catalog | [PNG](unknown-catalog-compact-light.png) | [PNG](unknown-catalog-compact-dark.png) | [PNG](unknown-catalog-desktop-light.png) | [PNG](unknown-catalog-desktop-dark.png) |

The functional suite covers profile selection, optional choices, empty review,
confirmed installed and absent states, independent catalog/registry failure,
retry and recovery, ordinary package details, return to the preserved plan,
search/filter and keyboard focus restoration. Scoped axe checks reject critical
and serious findings; unexpected nonlocal and mutation requests are rejected.
The historical UC-105 PNGs are kept unchanged. Review follow-up refreshes
only chooser and family-choices captures; the original unaffected
review/detail/empty PNGs retain their provenance from the initial UC-111 run.

[Catalog recovered without Files (compact light)](catalog-recovered-without-files-compact-light.png):
one focused keyboard regression exercises cached offered → failed → fresh
catalog excluding Files, restores focus to the plan heading on disappearance,
then recovers without stealing focus from Edit choices. The selection remains
in the plan. The stale Review action remains disabled.

Run with locked project dependencies and Playwright Chromium:

```sh
npm run build:shared
npm run check -w @usecloud/core-frontend
npm run visual:test -w @usecloud/core-frontend -- tests/store-profile-preview.spec.ts --project=compact --project=desktop --workers=2
```

The captures were generated with the built Core frontend served on localhost
using the optional config and installed system Chromium:

```sh
USECLOUD_CHROMIUM=/usr/bin/chromium npm run visual:test -w @usecloud/core-frontend -- --config playwright.setup-plan-local.config.ts --project=compact --project=desktop --workers=2
```
No real
install or runtime operation was tested.
