# AppHost recovery · review evidence

Chromium 156.0.8078.79, reduced motion, synthetic HTTP on the real Core route
`/apps/containers/entry?tab=one`. Before uses the AppHost and page sources
from `111767bb503ce82ac13979edcf71161f9896fd8d` with the same asset 503.
After uses `6b922a20a67269ae596d85fa25c2a4b6270f26df`. The recovered screen is a minimal test element
printing the route and existing grants. It does not run Containers.

Run `tests/app-host-recovery.spec.ts` in Core Playwright. Enter activates
Retry. The registry GET stays pending through the checking capture, then
returns 403. The window reports unconfirmed access and does not import
again. Space explicitly retries after the fixture recovers. Focus moves
to main. The test also exercises SDK failure, detach and remount and
checks that no non-GET request occurred. Each after state checks shell
geometry and serious/critical axe violations inside the window.

| Layout | Theme | Before 503 | After 503 | Checking | Registry 403 | Recovered |
|---|---|---|---|---|---|---|
| default desktop | dark | [before](default/desktop-dark-before.png) | [failed](default/desktop-dark-failed.png) | [checking](default/desktop-dark-checking.png) | [denied](default/desktop-dark-denied.png) | [recovered](default/desktop-dark-recovered.png) |
| default desktop | light | [before](default/desktop-light-before.png) | [failed](default/desktop-light-failed.png) | [checking](default/desktop-light-checking.png) | [denied](default/desktop-light-denied.png) | [recovered](default/desktop-light-recovered.png) |
| default compact | dark | [before](default/compact-dark-before.png) | [failed](default/compact-dark-failed.png) | [checking](default/compact-dark-checking.png) | [denied](default/compact-dark-denied.png) | [recovered](default/compact-dark-recovered.png) |
| default compact | light | [before](default/compact-light-before.png) | [failed](default/compact-light-failed.png) | [checking](default/compact-light-checking.png) | [denied](default/compact-light-denied.png) | [recovered](default/compact-light-recovered.png) |
| text-200 desktop | dark | — | [failed](text-200/desktop-dark-failed.png) | [checking](text-200/desktop-dark-checking.png) | [denied](text-200/desktop-dark-denied.png) | [recovered](text-200/desktop-dark-recovered.png) |
| text-200 desktop | light | — | [failed](text-200/desktop-light-failed.png) | [checking](text-200/desktop-light-checking.png) | [denied](text-200/desktop-light-denied.png) | [recovered](text-200/desktop-light-recovered.png) |
| text-200 compact | dark | — | [failed](text-200/compact-dark-failed.png) | [checking](text-200/compact-dark-checking.png) | [denied](text-200/compact-dark-denied.png) | [recovered](text-200/compact-dark-recovered.png) |
| text-200 compact | light | — | [failed](text-200/compact-light-failed.png) | [checking](text-200/compact-light-checking.png) | [denied](text-200/compact-light-denied.png) | [recovered](text-200/compact-light-recovered.png) |
| zoom-200 desktop | dark | — | [failed](zoom-200/desktop-dark-failed.png) | [checking](zoom-200/desktop-dark-checking.png) | [denied](zoom-200/desktop-dark-denied.png) | [recovered](zoom-200/desktop-dark-recovered.png) |
| zoom-200 desktop | light | — | [failed](zoom-200/desktop-light-failed.png) | [checking](zoom-200/desktop-light-checking.png) | [denied](zoom-200/desktop-light-denied.png) | [recovered](zoom-200/desktop-light-recovered.png) |
| zoom-200 compact | dark | — | [failed](zoom-200/compact-dark-failed.png) | [checking](zoom-200/compact-dark-checking.png) | [denied](zoom-200/compact-dark-denied.png) | [recovered](zoom-200/compact-dark-recovered.png) |
| zoom-200 compact | light | — | [failed](zoom-200/compact-light-failed.png) | [checking](zoom-200/compact-light-checking.png) | [denied](zoom-200/compact-light-denied.png) | [recovered](zoom-200/compact-light-recovered.png) |

Default and doubled root text use 1440×900 and 390×844. At 200% text the
focused Retry previously left feedback below the compact viewport.
The test now requires the entire status and a visible Retry during
checking and after denial. The fixture wraps its long permission string.

For the separate zoom rows, select **200%** page zoom in Chromium
Appearance in a fresh profile before navigation and run the normal-text
retry scenario. Measured CSS viewports were 720×450 (1440×900) and
320×500 (640×1000), both at devicePixelRatio 2. The additional attempt
at 390×844 with page zoom 200% produced 195 CSS px and failed the
horizontal overflow check. Core sets a global 320px minimum in
`src/app/styles/globals.css`. No global styles or thresholds changed.

[Before the focused feedback fix at aa50b88, compact dark with doubled text](text-200/before-compact-dark-denied.png) · [After](text-200/compact-dark-denied.png)
