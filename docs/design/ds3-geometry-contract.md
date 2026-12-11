# DS3 geometry and application layout contract

Base: `682787bd418a010d95d2d39da79bfff7ce3dfdfd`. Geometry only; owner-approved
charcoal palette and seed/mode preferences stay unchanged.

## Semantic radii

Use concentric corners on actual adjacent inset boundaries:
`R(inner) = max(0px, R(outer) - actual inset)`. Include borders in the inset;
do not round a flush shared edge or use concentric math for unrelated controls.
An inset uses the same token as the radius calculation, not a visual guess.

| CSS token               | Nominal value  | Purpose                                                  |
| ----------------------- | -------------- | -------------------------------------------------------- |
| `--shape-window`        | 28px / 1.75rem | Core outer window (not an app-owned duplicate window)    |
| `--shape-window-gap`    | 8px / 0.5rem   | Standard adjacent inward inset                           |
| `--shape-window-inner`  | 20px / 1.25rem | Attached surface with that 8px inset                     |
| `--shape-panel`         | 20px / 1.25rem | App group or independent panel                           |
| `--shape-panel-gap`     | 8px / 0.5rem   | Standard adjacent inward inset                           |
| `--shape-panel-inner`   | 12px / 0.75rem | Inset group inside a panel                               |
| `--shape-control`       | 12px / 0.75rem | Rectangular buttons, input, select                       |
| `--shape-row`           | 8px / 0.5rem   | Compact list/menu item                                   |
| `--shape-overlay`       | 28px / 1.75rem | Dialog, substantial sheet                                |
| `--shape-overlay-inner` | 20px / 1.25rem | Overlay group at the standard 8px inset                  |
| `--shape-shell`         | 20px / 1.25rem | Independent shell plate (not a pill)                     |
| `--shape-shell-inner`   | 12px / 0.75rem | Inset shell tile at the standard 8px inset               |
| `--shape-pill`          | 999px          | True capsule/circle: primary, icon-only, chips, switches |

All geometry scales in rem (pill caps at half actual short side). Existing
`--shape-xs/small/medium/large/extra-large/expressive/pill` are preserved;
new semantic names map to that scale. Tailwind aliases `rounded-shape-window`,
`rounded-shape-window-inner`, `rounded-shape-panel`, `rounded-shape-panel-inner`,
`rounded-shape-control`, `rounded-shape-row`, `rounded-shape-overlay`,
`rounded-shape-overlay-inner`, `rounded-shape-shell`, `rounded-shape-shell-inner`,
`rounded-shape-pill` expose the same values, not a second scale. Use a capsule
only where the component actually represents a pill. Use the existing 44px
minimum interaction size, not fixed height; labels may wrap.

## Canonical component geometry

- Buttons and text fields use control radius; primary and icon-only buttons,
  true status chips and switch tracks use pill. Switch thumb travel uses
  logical inline-start rather than a physical translation.
- TonalSurface, metric, quick-setting tile, feedback panel and technical panel
  use the panel radius. Compact skeleton/tooltip uses row radius.
- Compact SegmentedControl is a panel with the standard 8px inset and panel-inner
  buttons in both states. The visual variant uses panel cards with the same
  concentric preview radius. Do not change radius merely to signal selection.
- Menu/ContextMenu use panel plus panel-inner rows; their 1px border is included
  in the 8px inset. Substantial Popover uses overlay radius (same inset rule).
  App-specific dialogs use overlay radius and apply the corresponding inset
  calculation where a child surface actually meets the outer edge.
- Forced colors use explicit system ButtonText/ButtonFace for enabled shared
  buttons, independent selected edge and focus ring; do not force color pairs
  from ordinary theme into an OS high-contrast palette.

## Public AppLayout API

Named export `AppLayout` and type `AppLayoutProps` from `@usecloud/ui`.

```tsx
<AppLayout
  header={<PlanPicker />}
  startSidebar={<Sections />}
  bodyHeader={<Actions />}
  bodyFooter={<SelectionSummary />}
  endSidebar={<Details />}
  footer={<Status />}
  bodyLabel="Application content"
>
  <Content />
</AppLayout>
```

All six named slots are optional; `children` is the body, with no dummy
regions. Optional `bodyLabel`, `startSidebarLabel`, `endSidebarLabel`
name focusable scroll regions. Accept ordinary root div HTML attributes
(including className, aria-label and dir); optional `bodyClassName`.
`header` and `footer` span the full app grid. The central column contains
`bodyHeader`, body and `bodyFooter`; start/end denote logical inline-start/end
(left/right in LTR, mirrored in RTL). The DOM/focus order is header → start
sidebar → bodyHeader → body → bodyFooter → end sidebar → footer.
No AppLayout slot is Core AppWindow titlebar: Core owns title, close, dock,
desktop, safe areas and the bounded outer window. An app may omit every
slot except body. No automatic placeholder, app title or navigation markup.

At available app width <52.5rem (840px nominal), stack slots, with one
reachable scroll container. A single sidebar participates in a split at
52.5rem; with both sidebars use 64rem (1024px) before splitting. Container
queries use text-relative units, not standalone viewport checks. At split width,
start navigation is 13rem, end supporting pane is 18rem, central column minmax(0,1fr); independent bounded
scroll regions for sidebars and body keep app header/footer and body actions
reachable. Root is bounded by parent; uses logical CSS sizes and the adaptive layout
spacing tokens below. The supporting pane stretches the entire available
grid row between global header/footer; bodyHeader/bodyFooter are internal
to the central pane and never wrap, offset or divide the supporting pane.
No clipping of focus outlines, no JS resize listener,
no CSS order or fixed-position child. Unbounded parents may grow; official
host supplies bounded height. Long labels wrap and wide domain tables may own
a horizontal scroller; AppLayout itself must not cause horizontal overflow.
Provide semantic headings/nav within assigned slots; no built-in nested main.

### Visual polish: spacing and pane ownership

| Effective slot token        | Expanded | Compact/stacked |
| --------------------------- | -------- | --------------- |
| `--app-layout-gap`          | 16px     | 12px            |
| `--app-layout-inset`        | 12px     | 8px             |
| `--app-layout-pane-padding` | 16px     | 12px            |
| `--app-layout-body-padding` | 16px     | 12px            |

The `-expanded` / `-compact` semantic defaults live in theme tokens; AppLayout
sets the effective values inside its content grid (including older-host
fallbacks). Destination rails and global header/footer use the underlying window glass; inventory and end inspector retain independently bounded tonal surfaces. The shared central column owns a distinct rounded surface using the lowest semantic container role with a v1 surface fallback. Supply flat domain content, not another outer padded/bordered panel
around the complete sidebar. Only domain subgroups that genuinely need a
separate surface use their own panel. The central column owns the bodyHeader, body and bodyFooter, with
bodyHeader/body/footer sharing the same inline inset. A header/footer consumes
the adjoining body padding, so a toolbar-to-body gap is not doubled.
Global header/footer must be reserved for genuinely app-wide controls.
Optional AppLayout profiles keep the default geometry and HostContext v1 unchanged.
The `inventory-detail` profile combines a named navigationSidebar, start inventory and regular body without an end slot; at 55rem columns are 17:35:48 and at 70rem 15:38:47. The `document-browser` profile at 70rem uses 18:82 or 18:58:24 with a full-height inspector. The `section-navigation` profile at 70rem uses 20:80. All default thresholds and compact stacking remain unchanged.

Use public `buttonClassName({ tone, shape, iconOnly, className })` for native links
that represent the same kind of action as a Button. Button itself uses that
helper; for Install/Open use the same explicit `shape: "control" | "pill"` and any equal minimum width
on both; tone remains a separate color/priority decision. If shape is omitted,
existing primary/icon-only pill and supporting-control defaults are preserved. The helper affects presentation only; a navigation link stays a link
and an operation stays a button with its existing pending/disabled behavior.

## Compatibility and adoption

Pure composition in `@usecloud/ui` (React 19); no dependencies or new host calls.
Existing package entrypoints, exported component signatures and HostContext v1
remain stable; no new manifest capability, registry, route, style-injection or
portal contract. CSS stays scoped to the compiled UI stylesheet / app Shadow root.
SDK docs explain how to mount within existing root, not a new SDK runtime.
The new compiled UI utility aliases fall back to the corresponding legacy shape
values when a v1 host has not yet supplied new semantic tokens. This is not a
second theme, and does not require changing HostContext or a registered element.
Versions remain unchanged on this development branch; packaging owner chooses
new package/app versions later. Existing immutable independently installed apps
retain their compiled appearance until an approved versioned update.

Container metrics use shared `MetricWidget variant="compact"` with a neutral pane and semantic progress indicator; v1 hosts fall back to opaque semantic surface/outline roles. Files viewport-fixed details respect inherited system bar/dock insets, with standalone fallback spacing.

The transparent AppWindow header has a single semantic glass-edge divider and
a text-relative horizontal inset of 1rem on desktop / 0.75rem on compact
(including the window border); the identity plate radius follows that actual
inline inset. The desktop floating Dock bottom inset is 0.75rem, bounded by the device safe-area inset. Normal window and Files dialog clearances use the same Dock token, so lowering it does not put controls behind it. On compact (599px and below) the app titlebar and bottom Dock are not mounted; the top OS bar contains Home, a registered-app menu with current selection and shared application actions, and Control Center. App windows already occupy the expanded area to the lower safe area and retain a visually hidden accessible heading. Desktop window state is independent and restored after resizing.

Files capacity is an accessible available-space meter with exact confirmed
byte values, a proportional semantic track/fill, and a human-readable
percentage. Unknown values have no meter; cached values after a failure are
explicitly last known. The complement is not labelled as occupied bytes.
