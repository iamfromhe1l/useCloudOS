# Household recovery illustration (research only)

This Storybook-only concept explores whether a household user can distinguish
keeping a separate recovered copy alongside a current original from replacing
the current original with an earlier version. It is not the Backup Restore or
Files workflow, not an implementation commitment, and not a recovery tool.

The default example displays both fictional versions: the unchanged original,
edited on 14 October, and a differently named earlier copy from 10 October.
The alternative illustration shows only the earlier version occupying the
original name, alongside an explicit warning that recent edits might be lost.
The two buttons switch the **illustration**, never execute an operation. A
pressed state and live outcome region convey the selected example; both
buttons support keyboard operation. There is no confirmation or execution
control, destination selector, API, filesystem, permissions, or production
integration. All names and dates are invented.

## Research prompts

- Ask a participant which version would remain if they chose each illustration.
- Ask which example makes it easier to compare versions before deciding, and
  whether the original's recent edits appear protected.
- Ask whether it is clear that this is only an example and that actual recovery
  options and outcomes are unknown.

No participant research has yet been performed. A real workflow would require
separate product design, authorized operation semantics, and implementation
review; nothing here establishes that a particular backup can be restored.

## Reproduce and inspect

Use an existing checkout of the prototype PR branch
`feat/household-recovery-preview-prototype` with dependencies and Chromium
already present. The application source baseline was main
`d4218de109f3399d293819ea8f6250fbbbbece91`; the baseline alone does not contain
this story. From the checkout root:

```sh
npm run build:shared
npm run storybook:build -w @usecloud/core-frontend
USECLOUD_CHROMIUM=/usr/bin/chromium npm run visual:test -w @usecloud/core-frontend -- --config playwright.household-recovery.config.ts --project compact --project desktop --workers=2
```

The [story](../../core/frontend/stories/HouseholdRecoveryPreview.stories.tsx)
is named Prototype / Household recovery illustration / Preview. It uses
existing Material You PillButton and TonalSurface components and semantic
tokens. The compact layout stacks both choices and scrolls vertically.

The [opt-in browser test](../../core/frontend/acceptance/household-recovery.preview.ts)
loads the built Storybook locally, asserts the default copy, switches to
replacement via Tab and Enter, verifies the warning and selected state, returns
to the copy using Shift+Tab and Space, and checks axe and horizontal overflow
for both examples. Focus and selected state are asserted in both directions. It
aborts and records non-local, non-GET and API requests. This does not exercise
any actual Backup or Files operation.

## Browser evidence

Captured 2026-12-10, Debian 13, Chromium 156. All four runs passed and both
states in each run passed the scoped axe checks (no violations), with no
unexpected requests. These full-page PNGs are evidence, not visual baselines.

| Viewport | Theme | Separate copy | Replacement |
| --- | --- | --- | --- |
| 390 × 844 | Light | [PNG](evidence/household-recovery-preview/compact-light-copy.png) | [PNG](evidence/household-recovery-preview/compact-light-replacement.png) |
| 390 × 844 | Dark | [PNG](evidence/household-recovery-preview/compact-dark-copy.png) | [PNG](evidence/household-recovery-preview/compact-dark-replacement.png) |
| 1440 × 900 | Light | [PNG](evidence/household-recovery-preview/desktop-light-copy.png) | [PNG](evidence/household-recovery-preview/desktop-light-replacement.png) |
| 1440 × 900 | Dark | [PNG](evidence/household-recovery-preview/desktop-dark-copy.png) | [PNG](evidence/household-recovery-preview/desktop-dark-replacement.png) |

Review follow-up: all four keyboard-enhanced runs passed; all eight original
PNGs matched the new captures pixel for pixel.
