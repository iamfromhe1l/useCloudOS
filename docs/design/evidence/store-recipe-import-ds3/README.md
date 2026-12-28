# Store · Recipes and local import review

Chromium, synthetic API responses. Before is e8d291cd8332030a8ea7ce28eae3cec389724cb2.
After is the Store change in this branch. Both use the same recipe, IDs, versions
and package fixtures. No live GitHub traffic or installation. Desktop 1440×900,
compact 390×844. All four states have matching light and dark pairs at both sizes.

| Desktop dark | Before | After |
| --- | --- | --- |
| Local declarations | [Before](before-ready-top-desktop-dark.png) | [After](after-ready-top-desktop-dark.png) |
| Version review | [Before](before-comparison-desktop-dark.png) | [After](after-comparison-desktop-dark.png) |
| Compose image | [Before](before-image-desktop-dark.png) | [After](after-image-desktop-dark.png) |
| Recipe comparison | [Before](before-recipe-desktop-dark.png) | [After](after-recipe-desktop-dark.png) |

Check both rows in the initial desktop viewport. Catalog and registry refresh independently.
A version match says nothing about trust. Permissions and signature warnings stay visible
with package details collapsed. Keyboard activation of the disclosure retains focus.
The zoom captures show keyboard focus on the Store action with 200% root text size.

Run store-recipes.spec.ts and store-import-plan.spec.ts in Core Playwright with
USECLOUD_STORE_RECIPES_EVIDENCE and IMPORT_EVIDENCE pointing to an output directory.
