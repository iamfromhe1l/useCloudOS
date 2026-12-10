# Household accessibility audit and follow-up (UC-081)

Baseline for the initial evidence was PR #77 at
`cbd4efc76c78925e13cf455fe5e0dfd58c64c943`; the follow-up integrates
main `ea29fe7557a355872ba4d156b25ec8d655441d8a`. Synthetic fixtures only
(no actual installations, device measurements, user data or operations).

The review correctly identified that the initial compact enlarged-text
captures did not demonstrate usable controls: the long launcher broke short
words, dock controls overlapped, short system-bar labels were clipped, and
the Store placeholder was truncated. The follow-up keeps the existing
ordinary layout and functions, but:

- The compact desktop launcher grid reduces its column count when the
  available width in rem cannot accommodate readable labels.
- The compact dock scrolls horizontally rather than squeezing icons and
  short labels at constrained text widths; roving keyboard focus reveals
  each control within the rail. Long dock names still use the existing
  ellipsis, accessible full name and tooltip, not an assertion that the
  entire dock fits in one screen. The system bar allows the clock to wrap
  while retaining short app labels.
- Store shows a complete visible search label on narrow containers, and its
  card identity stacks, wraps long titles and uses a responsive title scale.
  The existing actions, filtering, search and Back behavior remain intact.
- Forced-color focus uses nonzero outlines; the launcher tooltip, Store
  selected filter and Open link use system colors for readable contrast.

## Test scope and reproduction

Use the PR branch `feat/household-accessibility`, existing dependencies and
Chromium. The test is locally runnable and included once in the existing Storage
frontend Home functional gate, using its existing job, Chromium and workers.
The audit executes compact/desktop cases and skips medium/large; all existing
Home and geometry tests remain selected. The separate strict visual gate and
reference baselines are unchanged. The combined test discovery selects 64
cases: 40 existing Home/geometry cases, 12 applicable household cases, and
12 household cases skipped by the existing compact/desktop restriction.

```sh
npm run build:shared
npm run build:budget -w @usecloud/core-frontend
USECLOUD_CHROMIUM=/usr/bin/chromium USECLOUD_HOUSEHOLD_ACCESSIBILITY_EVIDENCE=1 npm run visual:test -w @usecloud/core-frontend -- --config playwright.household-accessibility.config.ts --project compact --project desktop --workers=2
```

The [audit](../../../../core/frontend/tests/household-accessibility.spec.ts)
uses built UI with the existing synthetic fixtures. Normal-size Home/Store
overview and expanded/detail flows exercise actual Tab/Enter traversal,
including Technical details, catalog Details and Back. Enlarged-text checks
emulate 200% by doubling the root font size; **this is not full browser zoom**.
They assert document, workspace and Store panel horizontal geometry, unclipped
specified short labels and the main launcher text, non-overlapping dock
controls, keyboard reachability and viewport visibility of the disclosure,
dock actions, search and catalog actions. The enlarged Store identity can
exceed the visible panel height and is vertically scrollable; the evidence
captures the reachable focused title and Open action separately.

Axe is run on normal Home overview/expanded and Store overview/detail; on
enlarged-text Home overview/expanded and Store search/detail; and on the
forced-color Home launcher-focus and Store search-focus states. The test
filters WCAG 2.0/2.1 A/AA violations to serious/critical; this is a bounded
automated scan, **not WCAG conformance or a real assistive-technology test**.
Forced-color checks also assert outline style and width ≥2px on the actual
keyboard-focused launcher and search field.

Actual local Chromium 156 on Debian 13: 12/12 audit cases passed (compact
390×844 and desktop 1440×900; normal size both themes, enlarged and forced
colors dark only). The images below are real viewport captures, not strict
CI pixel baselines. Vertical scrolling and horizontal dock scrolling are
expected for enlarged text. The technical hostname retains its pre-existing
ellipsis and full underlying text; the test verifies that the widget is
reachable, not that the whole hostname is visible at once. No claims are made
for other zoom methods,
custom OS text settings, other browsers, or user research. On the same build,
37 Home/Store unit tests, 40 existing Home/geometry functional browser tests
and 16 existing Store-search browser tests (both themes) also passed.

## Evidence matrix

| Scenario | Compact light | Compact dark | Desktop light | Desktop dark |
| --- | --- | --- | --- | --- |
| Home, long launcher name | [PNG](home-light-compact.png) | [PNG](home-dark-compact.png) | [PNG](home-light-desktop.png) | [PNG](home-dark-desktop.png) |
| Home, Technical details expanded | [PNG](home-details-light-compact.png) | [PNG](home-details-dark-compact.png) | [PNG](home-details-light-desktop.png) | [PNG](home-details-dark-desktop.png) |
| Store, long catalog card | [PNG](store-light-compact.png) | [PNG](store-dark-compact.png) | [PNG](store-light-desktop.png) | [PNG](store-dark-desktop.png) |
| Store, detail view | [PNG](store-detail-light-compact.png) | [PNG](store-detail-dark-compact.png) | [PNG](store-detail-light-desktop.png) | [PNG](store-detail-dark-desktop.png) |
| Home, 200% root font size | — | [Overview](home-zoom-200-compact.png) / [details](home-zoom-200-details-compact.png) / [dock](home-zoom-200-dock-compact.png) | — | [Overview](home-zoom-200-desktop.png) / [details](home-zoom-200-details-desktop.png) / [dock](home-zoom-200-dock-desktop.png) |
| Store, 200% root font size | — | [Search](store-zoom-200-compact.png) / [catalog title](store-zoom-200-catalog-compact.png) / [Open](store-zoom-200-actions-compact.png) | — | [Search](store-zoom-200-desktop.png) / [catalog title](store-zoom-200-catalog-desktop.png) / [Open](store-zoom-200-actions-desktop.png) |
| Home + Store, forced colors (dark) | — | [Home](home-forced-colors-compact.png) / [Store](store-forced-colors-compact.png) | — | [Home](home-forced-colors-desktop.png) / [Store](store-forced-colors-desktop.png) |
