# GitHub importer offline preview — browser evidence

Actual Chromium captures of the isolated Storybook feature, based on `3c50c0ecf8a687c5c85048b91c47fcdfb2d39a46`. All repository references, descriptions and metadata are synthetic. No request to GitHub or a live Core was made. Desktop viewport 1440 × 900 (PNG 1440 × 932); compact 390 × 844 (PNG 390 × 876), including full-page Storybook padding.

| State            | Desktop light                             | Desktop dark                             | Compact light                             | Compact dark                             |
| ---------------- | ----------------------------------------- | ---------------------------------------- | ----------------------------------------- | ---------------------------------------- |
| empty            | [PNG](empty-desktop-light.png)            | [PNG](empty-desktop-dark.png)            | [PNG](empty-compact-light.png)            | [PNG](empty-compact-dark.png)            |
| ready            | [PNG](ready-desktop-light.png)            | [PNG](ready-desktop-dark.png)            | [PNG](ready-compact-light.png)            | [PNG](ready-compact-dark.png)            |
| partial          | [PNG](partial-desktop-light.png)          | [PNG](partial-desktop-dark.png)          | [PNG](partial-compact-light.png)          | [PNG](partial-compact-dark.png)          |
| unavailable      | [PNG](unavailable-desktop-light.png)      | [PNG](unavailable-desktop-dark.png)      | [PNG](unavailable-compact-light.png)      | [PNG](unavailable-compact-dark.png)      |
| invalid          | [PNG](invalid-desktop-light.png)          | [PNG](invalid-desktop-dark.png)          | [PNG](invalid-compact-light.png)          | [PNG](invalid-compact-dark.png)          |
| unavailable long | [PNG](unavailable-long-desktop-light.png) | [PNG](unavailable-long-desktop-dark.png) | [PNG](unavailable-long-compact-light.png) | [PNG](unavailable-long-compact-dark.png) |

All 20 original PNGs were visually inspected. The form retains focus when submitting with Enter and the normalized reference is displayed below it. The compact input may scroll horizontally inside the field, while all result fields wrap and the page itself has no horizontal overflow. Partial metadata distinguishes empty declared packages from unavailable Compose/version values. Invalid and unavailable outcomes are distinct.

After review of `512c2e4c9fdc455d4457484c1c6a8a9a016fd9bf`, all 20 original
recaptures were pixel-identical and retained. Four new captures show the
maximum-length 39-character owner and 100-character repository reference in
the unavailable state. The message wraps locally; the browser regression
asserts both message width and document width. All four new captures were
visually reviewed.

## Reproduce

On a prepared checkout with dependencies and Chromium available, run:

```sh
npm run storybook:build -w @usecloud/core-frontend
USECLOUD_RECIPE_STORYBOOK=1 USECLOUD_GITHUB_PREVIEW_EVIDENCE=/tmp/github-preview npm run visual:test -w @usecloud/core-frontend -- --config playwright.recipe.config.ts --project=compact --project=desktop --workers=2
```

Optional USECLOUD_CHROMIUM selects an installed executable. The combined suite includes the accepted 16 recipe checks and four GitHub preview scenarios, each traversing all six states with scoped axe and assertions for no API/external requests, no navigation links, keyboard submit, stale-result clearing and reset focus. Existing Storage CI reuses its Storybook/Chromium steps for both fixture suites. No actual imports or installation.

See [scope and handoff](../../github-importer-preview.md).
