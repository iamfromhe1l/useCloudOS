# UC-115-I · DS3 shared implementation evidence

Base `6fc74ab4b6bb32cf8924cc2b9404c7a6e3a663fd`; source checkpoint
`04c9b7d867f036db60d9544ac2a158c0ce4444c0` (subsequent evidence-only commit
contains these captures, documentation and no changed runtime). Source owner:
B1, `feat/ds3-foundation`. Compare to the [approved RFC](https://chatgpt.com/space/page_b5500e6e47048191ba40e0a1699eae0d).
The six original images were unavailable at the stated shared path on this
checkout; D's verified direct review in the RFC is the design reference. This
is not an independent pixel-level comparison to the originals or final visual
acceptance. D and B2 own the shell and system-application changes respectively.

## Browser evidence

Chromium 156.0.8078.79 (system executable), DPR 1, actual built Storybook
iframe and Core Vite route; local Roboto Flex/JetBrains Mono, Symbols Rounded,
MCU-derived seed roles. Seed Moss `#a7c957` and Lavender `#ab93e8`.
No backend or real data: existing local synthetic `mockBackend` fixture;
all other API paths return 404. `Settings` is the unchanged main route
consuming the new shared foundation, **not** B2's completed Settings redesign.

- [Storybook matrix](story-matrix.png) — eight desktop/compact × dark/light ×
  two seeds at 1440×900 and 390×844. Individual `story-*.png` originals appear
  alongside this contact sheet.
- [Settings matrix](settings-matrix.png) — identical dimensions/seeds/modes,
  actual consumer route `/settings`, before D/B2 integration.
- [Visual selection keyboard focus](story-visual-selection-focus.png), [object
  menu](story-object-menu-compact.png), [destructive confirmation](story-destructive-dialog-compact.png):
  actual Radix selection, keyboard open, Escape/focus return, Cancel focus.
- [320px with 200% text](story-320-200-percent.png): vertical reflow, no root
  horizontal overflow; ordinary primary action remains readable.
- [Forced colors selection](story-forced-colors.png), [forced colors controls](story-forced-colors-controls.png):
  explicit outline/check, switch and progress remain distinguished.
- [Old Containers build on new Core](legacy-containers-on-current-core.png):
  static version 0.2.0 independently rebuilt from the pinned main archive
  using old shared packages. Synthetic registry/API/asset responses only;
  no package installed or Docker operations. Existing Shadow DOM list visible,
  app inherits new host primary role; old package retains its own compiled style.
- [Machine-readable results](browser-results.json): viewport fit, loaded font,
  no page errors, eight Storybook axe WCAG 2/2.1 A/AA runs. Browser reduced-motion
  preference was enabled for matrix and interaction cases. No screen-reader
  or full WCAG conformance claim.

Reproduce from repository root with the locked dependencies (no new deps):

```sh
npm ci --no-audit --no-fund
npm run build:shared
npm run storybook:build -w @usecloud/core-frontend
python -m http.server 8767 --bind 127.0.0.1 --directory core/frontend/storybook-static
# another shell
npm run dev -w @usecloud/core-frontend -- --host 127.0.0.1 --port 5173 --strictPort
# another shell; optional old dist path must have been built from exact main
DS3_CHROMIUM=/usr/bin/chromium \
  DS3_LEGACY_CONTAINER_DIST=/path/to/base/apps/containers/frontend/dist \
  node packages/ui/test/ds3-browser-evidence.mjs
python packages/ui/test/ds3-contact-sheet.py
```

Storybook-only layout CSS is excluded from `npm pack`; the production UI CSS is
compiled once from its existing owner. Historical DS2 screenshot baselines
were not replaced or weakened. Strict route-specific visual baseline review,
all physical-device/NAS checks, reduced-transparency shell evaluation, full
integration CI, approved-source pixel comparison and installed-package update
lifecycle remain D/B2/C/integration gates. No backend/permission/data changes.

## Local validation and budget (exact source checkpoint)

Node 24.22.3, npm 11.19.1, existing locked dependencies. `npm run lint`,
`npm run lint -w @usecloud/core-frontend` (138-module FSD graph, no cycles),
`npm run build`, `npm run build:budget -w @usecloud/core-frontend`,
`npm run storybook:build -w @usecloud/core-frontend` and `npm test` passed.
Unit tests: Core 185, Backup 60, Containers 57, Files 53, SDK 3,
manifest 2, theme 10, UI 14; total 384. The theme tests independently verify
all generated role pairs, palette-cache migration, four seeds × both themes,
focus contrast and exact static fallback parity. All changed files pass scoped
Prettier; global `format:check` has 20 pre-existing warnings on archived main
(identical paths outside this module), deliberately not fixed here.
Package `npm pack --dry-run` confirmed stable CSS exports and that neither
stories nor test artifacts ship in either package.

| Metric                      | Main (same machine, fresh exact archive) | DS3 source |   Limit |
| --------------------------- | ---------------------------------------: | ---------: | ------: |
| Initial JS gzip             |                                144.6 KiB |  145.6 KiB | 150 KiB |
| Initial CSS gzip            |                                 12.9 KiB |   13.2 KiB |  40 KiB |
| Largest locale font subsets |                                 73.0 KiB |   73.0 KiB | 150 KiB |

The existing per-chunk budget also passed; no budget or CI configuration
changed. These are build measurements, not physical NAS timings. Full visual
snapshots are not rebaselined while consumer designs are in progress. The
shared browser runner captured 23 screenshots (plus two contact sheets), eight
axe runs with no reported violations and the old independent Containers bundle
smoke. GitHub workflows target main, so an integration-branch Draft PR does
not substitute for final exact-head release CI.
