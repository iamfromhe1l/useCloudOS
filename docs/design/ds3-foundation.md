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

## Shared inventory and retirement

| Existing owner / entrypoint                                   | Decision                                                                  | Consumer note                                                                            |
| ------------------------------------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `theme/src/theme.ts`, `cache.ts`                              | Replace role generation in place; v5 cache                                | Existing mode/seed keys, semantic names and host v1 unchanged                            |
| `theme/styles/theme.css`                                      | Replace default fallbacks with exact generated values                     | Add only role aliases; no second theme bundle                                            |
| `theme/styles/tokens.css`, `typography.css`                   | One scale; revise geometry, retain readable type sizes                    | Core retains geometry/safe-area; optional shared AppLayout owns content grid             |
| `@usecloud/theme/css`, `/tailwind`, `/typography`             | Retain exports                                                            | Existing imports resolve; newer roles fall back to established pairs in Tailwind aliases |
| `PillButton` / `Button`, IconButton, TextField                | Replace styling; retain native APIs                                       | Primary/quiet/neutral/danger, icon-only and accessible names                             |
| `StatusChip`, MetricWidget, Surface, States, history/feedback | Revise tonal hierarchy and spacing; retain lean primitives                | Unknown progress never fabricated; no domain fetching                                    |
| `SegmentedControl`, Switch, QuickSettingTile                  | Retain Radix behavior; optional decorative visuals and explicit selection | Use `visual` for B2 appearance previews, no second radio implementation                  |
| `Icon`, Tooltip, TerminalPanel, OverflowText, PortalProvider  | Retain assets and behavior; default icon size 24                          | AppIcon remains D's registry-based shell primitive                                       |
| `@usecloud/ui/css`, `/selection`, `/overlays`                 | Retain single compiled source, lazy overlay entry                         | No production Storybook CSS; no new dependencies or package version bump here            |
| `cn`                                                          | Retain API; recognize named type/radius scale                             | Avoid conflicting radius rules and accidental removal of semantic text size              |
| `usecloudos-theme-v2`                                         | Retire generated cache namespace                                          | Only migration cleanup/test references remain; never remove settings                     |
| Historical DS2 snapshots and concept branches                 | Archive by reference; not active build                                    | Do not rebaseline old screenshots here. D/B2/C reconcile accepted route evidence.        |

Core's `src/app/styles/{tokens,theme,typography}.css` and each official app's
`src/style.css` remain consumer-owned. They import the common theme and retain
only their layout/host concerns; D/B2 and the later app owners remove remaining
private duplicated values when migrating their surfaces. No edits to those
routes, `main`, or held #64/#75/#81/#96/#100/#101 were made in this module.
If accepted into main, merge normally into integration, retain the new behavior
and tests, and adapt visual selectors only after comparison. Official installed
apps require ordinary versioned updates, keeping immutable historical packages
compatible, not an attempt to overwrite their styles through Shadow DOM.

## Historical dark forest refinement (owner feedback 15:20 MSK)

Superseded by the accepted palette checkpoint `682787bd418a010d95d2d39da79bfff7ce3dfdfd`; its cache is v5. The following values document the earlier experiment, not current defaults.

The first shared neutral calculation was too close to olive-black. Dark
Moss now uses the green forest anchor `#24674a`, half of the normal Material
harmonization hue shift, HCT chroma 23, and larger, visible tone steps
(11/15/18/22/27/31). Default window surface `#13321f`, grouped workspace
`#1c3b27`, shell surface `#274631`, higher group `#30503a`; default primary
`#bedd74`, soft primary-container `#51622b`, sage selection `#386045`.
Role names and on-color pairing stay identical. The existing app icon plate
contract uses primary/secondary/tertiary-container with their paired on-colors;
D owns AppIcon sizing and shell composition. No extra icon library, local
palette or theme switch. Light values are preserved byte-for-byte; custom
seed still drives accent hue and harmonizes the surrounding dark forest.
Historical cache namespace v4 invalidated previous v2/v3 computed palettes, not settings.
The contrast test matrix and default forest hue/tonal-step assertions guard
against a return to near-black/brown blocks.
For a stronger launcher visual, the shell may use the existing solid paired
primary/on-primary, secondary/on-secondary or tertiary/on-tertiary colors on
its identity plate; the role stays unchanged across the app, with quieter
container pair for compact context. Do not hardcode RGB or invent extra icon
palette variables. Launcher geometry, glyph scale and wallpaper remain D's
responsibility.
