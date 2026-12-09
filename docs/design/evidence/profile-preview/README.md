# Setup profile preview — browser evidence

Actual Chromium captures of the isolated Storybook component, not an integrated
setup or onboarding page. The application names and availability data are
synthetic fixtures; no family data is read. Base:
`d7db9b4d51cb72dac0b72d6e0ad3c12df913cd98`. Viewports: desktop 1440 × 900,
compact 390 × 844; full-page PNG heights include the Storybook decorator and
scrollable content.

| Profile     | Desktop light                        | Desktop dark                        | Compact light                        | Compact dark                        |
| ----------- | ------------------------------------ | ----------------------------------- | ------------------------------------ | ----------------------------------- |
| Family      | [PNG](family-desktop-light.png)      | [PNG](family-desktop-dark.png)      | [PNG](family-compact-light.png)      | [PNG](family-compact-dark.png)      |
| Home Server | [PNG](home-server-desktop-light.png) | [PNG](home-server-desktop-dark.png) | [PNG](home-server-compact-light.png) | [PNG](home-server-compact-dark.png) |

All eight original captures were inspected. Titles, the read-only caveat, the
availability notes and the synthetic-data footnote wrap without horizontal
overflow in both themes and both viewports. Family pre-selects Files and shows
"1 of 3 suggested applications selected"; Home Server selects nothing and shows
"0 of 3". Available, Unavailable and Unknown chips are visually distinct and
paired with their explanatory notes. The component renders no buttons, so there
is no Install, Apply or Remove control to review. The scoped Playwright axe run
found no critical or serious violations, and the route interception rejected no
unexpected API or external requests. No production design or axe thresholds were
altered.

## Reproduce

From a prepared repository checkout with dependencies and Chromium installed,
build Storybook, then run the separate config. It serves only the local static
Storybook assets; the test intercepts and rejects unexpected API and non-local
requests.

```sh
npm run storybook:build -w @usecloud/core-frontend
cd core/frontend
USECLOUD_PROFILE_STORYBOOK=1 USECLOUD_PROFILE_EVIDENCE=/tmp/profile-evidence ../../node_modules/.bin/playwright test --config playwright.profile-preview.config.ts --project compact --project desktop --workers 2
```

Optional USECLOUD_CHROMIUM selects a preinstalled browser. No package
installation, registry access, network service calls, family data or runtime
operations are involved. See [format and handoff](../../profile-preview.md).
