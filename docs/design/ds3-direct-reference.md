# DS3 direct reference foundation

Baseline c757c6d0ae16f0c7b78a58a479c3502b0d13308f. Owner asks literal reference
geometry. Originals not locally accessible (shared path missing, authorized
Library transfer denied HTTP 403); implementation follows supplied measured
proportions and description. No screenshot backgrounds or private input files.

Shared glass contract in theme.css: --uc-glass-surface (solid safe fallback),
--uc-glass-fill (window/chrome), --uc-glass-pane (nested translucent tonal
surface), --uc-glass-edge (neutral light edge), --uc-glass-blur (28px).
Light theme and reduced transparency get dedicated semantic behavior, not
consumer-local colors. Use pane for nested surfaces, fill+blur for standalone
shell surfaces; do not stack blur filters in AppLayout. AppLayout API, columns,
insets and 200% reflow thresholds remain unchanged.

## Home and Shell decisions

- At desktop the left two-column launcher rail and main two-column grid follow
  the supplied x≈55–270 and x≈315–1480 proportional placement at 1536×961.
  Upper row pairs the two-line heading with truthful server state; central
  row pairs available space with total minus available (explicitly not
  labelled occupied file bytes); lower row is actual Files and Backup links.
  No photos/calendar/weather/backup timestamps were invented.
- Shared window uses a single backdrop filter, near-edge workspace inset,
  compact left-aligned title, glyph and controls. Compact title wraps into an
  independent row when necessary. Floating Dock has a true capsule with
  concentric inset geometry and outlined active item; compact retains scrolling.
- Wallpaper is original local SVG artwork, with pale large corner shapes,
  very dark forest field and localized reading scrim. Light uses the same
  composition with pastel colors. Uploaded images stay intact; system bar
  gets a reading surface on arbitrary wallpaper.
- Home cards use dark translucent tonal glass, restrained organic vector/CSS
  accents, lime capacity meter instead of an olive-filled hero.
- Theme cascade: both OS reduced-transparency and forced-colors selectors
  match the light selector specificity. The targeted actual Chromium alpha
  test waits for the actual theme, resolves computed CSS background colors,
  samples each independently, and verifies opaque fill/pane and zero blur.

## Inventory/detail shared profile

AppLayout's opt-in `profile="inventory-detail"` with `navigationSidebar` and
`startSidebar` (no end slot) locates the discovery rail, inventory and regular
body in independent named scroll regions. At 70rem the columns use 15:38:47
ratios; at 55rem they adjust to 17:35:48. Below 55rem the layout stacks;
Containers intentionally hides the two discovery/inventory regions and
retains the existing Back control/focus fallback. Other AppLayout profiles
and existing sidebar thresholds are unchanged.
