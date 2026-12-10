# Store Recipes — browser evidence

Actual Chromium captures based on `d7db9b4d51cb72dac0b72d6e0ad3c12df913cd98`. The first five rows are the real /store entry point using synthetic application catalog and registry HTTP responses; the bundled recipe metadata comes from accepted project manifests/READMEs. The last two rows are the same StoreRecipesView mounted in Storybook with intentionally empty or invalid synthetic collections. These fixture-only source states are not represented as a production catalog outage.

Desktop viewport 1440 × 900, compact 390 × 844. Storybook full-page padding produces 1440 × 932 and 390 × 876 PNGs; Store captures use the actual viewport.

| State               | Desktop light                                | Desktop dark                                | Compact light                                | Compact dark                                |
| ------------------- | -------------------------------------------- | ------------------------------------------- | -------------------------------------------- | ------------------------------------------- |
| chooser             | [PNG](chooser-desktop-light.png)             | [PNG](chooser-desktop-dark.png)             | [PNG](chooser-compact-light.png)             | [PNG](chooser-compact-dark.png)             |
| ready-top           | [PNG](ready-top-desktop-light.png)           | [PNG](ready-top-desktop-dark.png)           | [PNG](ready-top-compact-light.png)           | [PNG](ready-top-compact-dark.png)           |
| ready-bottom        | [PNG](ready-bottom-desktop-light.png)        | [PNG](ready-bottom-desktop-dark.png)        | [PNG](ready-bottom-compact-light.png)        | [PNG](ready-bottom-compact-dark.png)        |
| returned            | [PNG](returned-desktop-light.png)            | [PNG](returned-desktop-dark.png)            | [PNG](returned-compact-light.png)            | [PNG](returned-compact-dark.png)            |
| catalog-unavailable | [PNG](catalog-unavailable-desktop-light.png) | [PNG](catalog-unavailable-desktop-dark.png) | [PNG](catalog-unavailable-compact-light.png) | [PNG](catalog-unavailable-compact-dark.png) |
| source-empty        | [PNG](source-empty-desktop-light.png)        | [PNG](source-empty-desktop-dark.png)        | [PNG](source-empty-compact-light.png)        | [PNG](source-empty-compact-dark.png)        |
| source-invalid      | [PNG](source-invalid-desktop-light.png)      | [PNG](source-invalid-desktop-dark.png)      | [PNG](source-invalid-compact-light.png)      | [PNG](source-invalid-compact-dark.png)      |

The ready view scrolls within the existing Store window; top and bottom captures together preserve the full declaration, both apps and caveats. The returned view shows the previous query/Installed filter/count; focus is asserted in the test. The empty and invalid source fixtures do not expose install actions and issue no requests.

## Review and verification

Initial browser captures showed the compact toolbar wrapping Store options
onto an isolated row. The Recipes control was moved next to (but outside) the
application filter group, keeping search and Store options together. The final
catalog count may wrap to its own line; the filter stays intact. The final
integrated states were recaptured after this refinement. Existing recipe
preview layout and the isolated source-state fixture views did not change.

## Reproduction

On a prepared checkout with Chromium and dependencies:

```sh
USECLOUD_STORE_RECIPES_EVIDENCE=/tmp/store-recipes npm run visual:test -w @usecloud/core-frontend -- tests/store-recipes.spec.ts --project=compact --project=desktop --workers=2
npm run storybook:build -w @usecloud/core-frontend
USECLOUD_RECIPE_STORYBOOK=1 USECLOUD_STORE_RECIPES_EVIDENCE=/tmp/store-recipes npm run visual:test -w @usecloud/core-frontend -- --config playwright.recipe.config.ts --project=compact --project=desktop --workers=2
```

The normal Storybook browser configuration uses official Playwright Chromium, with optional USECLOUD_CHROMIUM for a preinstalled executable. Local captures used system Chromium via the ordinary temporary config for the integrated Store tests, and the configured optional executable for Storybook. No test threshold changed. See [recipe contract](../../catalog-recipes.md#store-integration-uc-063).
