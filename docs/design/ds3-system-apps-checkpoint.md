# DS3 system applications — consumer checkpoint

Base: `6fc74ab4b6bb32cf8924cc2b9404c7a6e3a663fd`.
Reference: [approved RFC](https://chatgpt.com/space/page_b5500e6e47048191ba40e0a1699eae0d),
especially Store Selected-04 and Settings Selected-05. The RFC contains
D's direct review of the six originals; original image files were not
available in this checkout. This checkpoint does not claim pixel sign-off.

## Consumer inventory and boundary

- Store catalogue/search/filter/detail, local recipes, setup plan, migration
  review, sideload, install/update confirmation and history; pending, empty,
  unavailable and stale responses; Open and management links. Existing
  lifecycle, permission text and focus/return behavior remain unchanged.
- Settings: appearance (mode/seed/wallpaper/transparency), installed apps,
  account & publisher trust, accessibility, device/developer disclosure,
  About and the existing disabled network placeholder.
- Storage: distinct system/data/other locations, capacity/used/available,
  confirmed usage, stale/paused/error/empty/Retry. No disk operations.

Common consumers: AppWindow and AppIcon (shell owner D), shared PillButton,
StatusChip, SettingsSection, TonalSurface, Progress, InfoRow, Switch,
SegmentedControl, loading/empty/error and existing dialog primitives (B1).
No token definitions or shared implementation changes in this branch.

## Contract requests for integration

- Keep existing semantic roles and paired on-colors, shape/type scales,
  focus and 44px action rhythm; common forced-colors/reduced-motion behavior.
- AppIcon: one consistent manifest identity across Dock and catalog,
  accessible compact/list and featured emphasis sizes without local glyph copy.
- SegmentedControl or equivalent existing selection primitive: support
  optional decorative content for each labeled option with visible selected
  outline/check, while retaining current keyboard semantics and default
  labels. The current checkpoint keeps existing mode controls and a
  separate read-only visual preview; final integration should unify them.
- SettingsSection/TonalSurface/Progress and action buttons should provide
  the final surface hierarchy instead of local variant definitions.

## Independent work

Compact catalog list with one featured tonal emphasis, clear action column,
existing details and data states; Settings rail and pane hierarchy,
schematic previews derived from actual generated light/dark palettes,
responsive seed grid and larger existing wallpaper preview; available data
space emphasized without summing filesystems. Test assertions for generated
theme preview and existing operation/navigation behavior.

Scoped baseline-host checks: Core typecheck/build, 77/77 Store/Settings unit tests;
compact Settings hierarchy and palette selection 2/2; ordinary Store
filter/detail/Back keyboard journey desktop and compact 2/2, including axe.
The captured Store route was visually inspected, but still uses the old host.

This is a **pre-contract checkpoint**, not a release or visual baseline.
After B1 and D checkpoints are accepted: sync through the integration branch,
unify mode selection with shared primitive, run the accepted reference
matrix on actual routes (desktop/390, light/dark, two seeds, meaningful
states, reflow/forced colors/reduced motion/keyboard), verify strict existing
tests and budgets. Keep historical accepted PNGs unchanged until the final
canonical comparison is reviewed. Held #64/#75/#81 and active #96/#100/#101
are not modified here; their accepted behavior/evidence needs explicit
transfer if merged before final integration. Runtime install/package gates
are NOT RUN.

## Second independent consumer checkpoint

The remaining subpages use the same semantic primitives: compact detail
permission list; one divided surface for setup selections, reviewed
recommendations, local migration inventory and recipe rows; installed-app
management and permission row layout; account/session and publisher trust
groups; scrollable ordinary removal dialog; About and device/accessibility
section structure, unchanged network placeholder. Storage shows reported
/data first, retaining distinct root and other mounts. No changes to
operation handlers, request types, permission behavior, existing route
semantics or local-preview constraints. Recipe local-only test resolves its
existing trusted test origin from Playwright baseURL rather than a fixed port.

Scoped checks: 113/113 targeted units across 21 files, Core typecheck/build,
changed-file lint and format. Compact/light browser: 7/7 covering setup plan,
migration review, recipes, account/settings, storage, ordinary synthetic
OCI lifecycle and update review. Data-first Storage follow-up: 9/9 units
and 1/1 targeted browser, plus build. Actual intermediate captures:
[pre-contract gallery](evidence/ds3-system-apps-pre-contract/README.md).

The integration branch still pointed to the original base at this check.
No final DS3 visual readiness claim. Personal pixel review of approved
originals NOT RUN (shared files absent in this workspace; the RFC directly
records D's observations). No repeated materialization attempts.
