# Family member preview (UC-103)

Actual Chromium captures of the isolated **Prototype / Family member preview**
Storybook story, using invented example content only. The selected illustration
changes without any application route, real account, file or network action.

| Example                   | Desktop light                  | Desktop dark                  | Compact light                  | Compact dark                  |
| ------------------------- | ------------------------------ | ----------------------------- | ------------------------------ | ----------------------------- |
| Home illustration         | [PNG](home-desktop-light.png)  | [PNG](home-desktop-dark.png)  | [PNG](home-compact-light.png)  | [PNG](home-compact-dark.png)  |
| Shared files illustration | [PNG](files-desktop-light.png) | [PNG](files-desktop-dark.png) | [PNG](files-compact-light.png) | [PNG](files-compact-dark.png) |
| Empty folder illustration | [PNG](empty-desktop-light.png) | [PNG](empty-desktop-dark.png) | [PNG](empty-compact-light.png) | [PNG](empty-compact-dark.png) |

Desktop: 1440 × 900; compact: 390 × 844. The captures show the actual
Storybook canvas, not screenshots of production Home or Files. The test
checks keyboard traversal, live status, no horizontal overflow, visibility
of the illustrated panel and scoped axe (WCAG 2 A/AA and 2.1 A/AA).
No actual user/permission or filesystem behavior is verified.

## Reproduce

With locked project dependencies and Chromium:

```sh
npm run build:shared
npm run check -w @usecloud/core-frontend
npm run storybook:build -w @usecloud/core-frontend
USECLOUD_CHROMIUM=/usr/bin/chromium npm run visual:test -w @usecloud/core-frontend -- --config playwright.household-member-preview.config.ts --project=compact --project=desktop --workers=2
```

The standalone config uses the existing Playwright Chromium by default.
The test captures three images per scenario in its output directory. Existing
CI and application routes are unchanged. See
[prototype scope and limits](../../household-member-preview.md).
