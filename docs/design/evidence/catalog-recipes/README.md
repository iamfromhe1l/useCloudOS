# Catalog recipe preview — browser evidence

Actual Chromium captures of the isolated Storybook component, not an integrated Store page. The fixture names and data are invented. Base: `01ac72d8937478f02689d6f8118dccce9f929ac7`. Viewports: desktop 1440 × 900, compact 390 × 844; full-page PNG heights include the Storybook decorator and scrollable content.

| State   | Desktop light                    | Desktop dark                    | Compact light                    | Compact dark                    |
| ------- | -------------------------------- | ------------------------------- | -------------------------------- | ------------------------------- |
| ready   | [PNG](ready-desktop-light.png)   | [PNG](ready-desktop-dark.png)   | [PNG](ready-compact-light.png)   | [PNG](ready-compact-dark.png)   |
| empty   | [PNG](empty-desktop-light.png)   | [PNG](empty-desktop-dark.png)   | [PNG](empty-compact-light.png)   | [PNG](empty-compact-dark.png)   |
| invalid | [PNG](invalid-desktop-light.png) | [PNG](invalid-desktop-dark.png) | [PNG](invalid-compact-light.png) | [PNG](invalid-compact-dark.png) |

All twelve final captures were inspected: titles, trust caveat, dependencies and requirements wrap without horizontal overflow. Empty and invalid declarations are distinct. The first capture run exposed concurrent Storybook/Playwright axe execution; the repeat selects manual addon mode in its isolated URL and retains the full scoped Playwright axe check. No critical or serious violations were found. No production design or axe thresholds were altered.

## Reproduce

From a prepared repository checkout with dependencies and Chromium installed, build Storybook, then run the separate config. It serves only the local static Storybook assets; the test intercepts and rejects unexpected API and non-local requests.

```sh
npm run storybook:build -w @usecloud/core-frontend
cd core/frontend
USECLOUD_RECIPE_STORYBOOK=1 USECLOUD_RECIPE_EVIDENCE=/tmp/recipe-evidence ../../node_modules/.bin/playwright test --config playwright.recipe.config.ts --project compact --project desktop --workers 2
```

Optional USECLOUD_CHROMIUM selects a preinstalled browser. No package installation, actual upstream access, network service calls or runtime operations are involved. See [format and handoff](../../catalog-recipes.md).
