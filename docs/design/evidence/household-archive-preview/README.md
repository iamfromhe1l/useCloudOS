# Household archive preview (UC-107)

Actual Chromium captures of **Prototype / Household archive preview** in
the isolated Storybook canvas. All examples are invented, no file contents
are opened and choosing a purpose never moves or sorts them.

| State                | Desktop light                     | Desktop dark                     | Compact light                     | Compact dark                     |
| -------------------- | --------------------------------- | -------------------------------- | --------------------------------- | -------------------------------- |
| Inbox, no choice     | [PNG](inbox-desktop-light.png)    | [PNG](inbox-desktop-dark.png)    | [PNG](inbox-compact-light.png)    | [PNG](inbox-compact-dark.png)    |
| Photo — Memories     | [PNG](photo-desktop-light.png)    | [PNG](photo-desktop-dark.png)    | [PNG](photo-compact-light.png)    | [PNG](photo-compact-dark.png)    |
| Receipt — Purchases  | [PNG](receipt-desktop-light.png)  | [PNG](receipt-desktop-dark.png)  | [PNG](receipt-compact-light.png)  | [PNG](receipt-compact-dark.png)  |
| Document — Documents | [PNG](document-desktop-light.png) | [PNG](document-desktop-dark.png) | [PNG](document-compact-light.png) | [PNG](document-compact-dark.png) |
| Empty example        | [PNG](empty-desktop-light.png)    | [PNG](empty-desktop-dark.png)    | [PNG](empty-compact-light.png)    | [PNG](empty-compact-dark.png)    |

Desktop: 1440 × 900; compact: 390 × 844. Screenshots are viewport captures of
the real Storybook story, not production Files. Lower content may require
scrolling. The keyboard walkthrough checks selection/reset, all three
unchanged entries, live status, app-scoped axe (WCAG 2 A/AA and 2.1 A/AA),
no horizontal overflow and absence of operational controls. Nonlocal,
API and non-GET requests are rejected.

## Reproduction

With installed locked project dependencies and Chromium:

```sh
npm run build:shared
npm run check -w @usecloud/core-frontend
STORYBOOK_DISABLE_TELEMETRY=1 npm run storybook:build -w @usecloud/core-frontend
USECLOUD_CHROMIUM=/usr/bin/chromium npm run visual:test -w @usecloud/core-frontend -- --config playwright.household-archive-preview.config.ts --project=compact --project=desktop --workers=2
```

The configuration uses the installed Playwright Chromium by default.
The isolated browser tests capture five images per scenario; no existing
CI jobs or snapshots were changed. See
[scope and architecture question](../../household-archive-preview.md).
