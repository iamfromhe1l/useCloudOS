# DS3 · shared contract (UC-115-I)

Approved source: [Design 3 RFC](https://chatgpt.com/space/page_b5500e6e47048191ba40e0a1699eae0d)
with its six approved images. Integration base `6fc74ab4b6bb32cf8924cc2b9404c7a6e3a663fd`.
This is the implementation handoff, not a second theme. DS2 historical screenshots
remain evidence, not the target. No new product features are implied by mockups.

## Consumer contract

- Keep all existing `--uc-*`, `--shape-*`, `--type-*`, `--space-*`, Tailwind
  aliases and public React signatures. Theme mode/seed keys and host version
  remain stable. Forest-leaning neutral tonal surfaces, seed-derived primary and
  semantic responsibility pairs; cache version changes with palette computation.
- Workspace/shell and app chrome use semantic role aliases from theme CSS:
  `--uc-desktop-surface` / `--uc-on-desktop-surface` (wallpaper fallback),
  `--uc-shell-surface` / `--uc-on-shell-surface` (bar, Dock, Control Center),
  `--uc-window-surface` / `--uc-on-window-surface` (opaque workspace),
  `--uc-selection` / `--uc-on-selection` (current item), `--uc-focus-ring`.
  All derive from existing paired Material roles; no separate theme instance.
  Tailwind aliases have the same names without `--uc-`.
- Geometry: base 4px, groups 8/12/16/24/32px. xs 6, small 8, medium 12,
  large 20, extra-large/window 28, pill only selected/compact groups; shared
  `--shape-expressive: 2rem 2rem 0.75rem 2rem` for a single focal surface.
  `--control-min-size: 2.75rem` (44px at ordinary font size),
  `--row-min-size: 3.5rem`, no fixed row height when text grows. Core owns
  safe areas/window/bar/dock geometry; consumers own domain layout.
- Typography: existing Roboto Flex and JetBrains Mono. Body 15–16, secondary
  13–14, titles 19–24; use existing scale. No hero headings in apps.
- Selection pair denotes current object, not success. Status pair always
  accompanied by words/meaningful glyph. Use primary for one important action;
  quiet/neutral supporting controls and danger only for destructive actions.
  Preserve `PillButton`, `IconButton`, `StatusChip`, `TonalSurface`, `InfoRow`,
  `SettingsSection`, existing feedback and Radix portal APIs. Surface grouping
  should be sparse; avoid decorating each row as a card.
- Icons are existing local Symbols Rounded weight 400, 24 default (20 compact),
  32–40 app identity; preserve registry/manifests and one matching icon per
  app. App tile background pairs from theme, no invented icon paths. Core owns
  launcher composition. A required accessible name is not an icon tooltip.
- Motion fast/standard/enter 120/180/220ms; reduced motion removes spatial
  transformations. Independent focus ring; forced colors preserve visible
  focus and selection. Use solid surfaces for windows/dialogs; shell may
  use limited blend/blur with opaque fallback. No idle animation.
- CSS entrypoints remain `@usecloud/theme/css`, `/tailwind`, `/typography` and
  `@usecloud/ui/css`; APIs `.`, `/overlays`, `/selection` remain stable.
  Compiled UI styles precede consumer Tailwind. No `--ds3-*` duplicates,
  late overrides, local duplicated controls, undocumented mockup functionality.

## Ownership and migration

B1 owns shared package defaults and common stories/tests; D shell/Home; B2
system applications. Tell B1 about missing generic roles; don't create copies.
Canonical DS3 values replace DS2 at source. Keep old installed app contracts
working; immutable packages require normal versioned updates, not rewriting
Shadow DOM. No API/permission changes. Strict existing checks and budgets stay.

### Shared visual selection (B2 handoff)

`SegmentedControl.options` accepts optional `visual?: ReactNode` per `{ value,
label }`. Any visual option enables the wrapping preview layout, with a selected
edge and check, stable text label and unchanged Radix single-selection behavior.
Visuals are decorative/noninteractive (no nested controls, links or meaningful
text); the consumer supplies actual palette/wallpaper preview content. The
existing string-only options retain the compact segmented layout. No new
component or local selection implementation is necessary.
