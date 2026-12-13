# UC-115 DS3 visual polish — shared foundation and shell

Base: `16faafa2754343dc73a6091e73162851073192a2`. Source:
`7a40ddea040870e9d4334e47c14be0f9733ec884`. Shared contract/dependency
checkpoints `1299002ec226aab1a83743a52dac8bed1ec6bb4c` and
`af7ecb8722441cd902aa554fb287722fc979ae84`. No application's source,
palette, manifest, version, dependencies, backend or rights changed.

## Shared layout (actual compiled independent Custom Element fixture)

Desktop 1440×900: column gaps 16px, outer inset 12px, independent single
tonal side panes and central inline padding 16px. Start/end panes and
central column all have y=116 and bottom=824, height 708px: the right
pane is 288px wide and spans the entire middle row, including the vertical
extent of the central bodyHeader/bodyFooter. RTL reverses physical panes
and preserves the same measured gaps. Compact 390×844: gaps 12px,
inset 8px, pane/body padding 12px; slots stacked in DOM order. At 200%
compact, no horizontal overflow; last footer is reachable by scrolling
and keyboard in forced colors. The synthetic stress fixture deliberately
contains long repeated text, not production data. Independent Install
button and Open link have different tones but identical explicit control
shape and measured 96×44px, radius 12px.

No AppLayout prop/signature or HostContext change; thresholds stay
52.5/64rem. Consumer must remove redundant padding/background/border from
outer slot wrappers; use bodyHeader/bodyFooter for central-only controls.
See current [contract](../../ds3-geometry-contract.md).

## Shell (actual Core production preview, synthetic Containers)

- Home selected Dock tile has transparent background and a 1px accent
  edge. Switching Home → Containers preserves each tile's measured
  width/height/border thickness. The existing app row is in the actual
  viewport (not merely a visible DOM node).
- Desktop centered window title error 0px; compact normal 0.016px and
  compact 200% 0px. Actual window icon inset is 8px including border,
  outer/icon radii 28/20 desktop and 20/12 compact. At 200% the title
  forms its own centered row, the icon moves below and still matches
  horizontal inset 16px with outer/icon radii 40/24. Controls remain
  ≥44px and do not overlap title text.
- Initial high-contrast browser probe showed UA-adjusted link borders
  could be identical; fixed with explicit system border colors (child
  forced adjustment restored), no selection size difference. Targeted
  compact retest PASS. Normal desktop screenshot unchanged by forced-only
  CSS delta. Dock blur disables in forced colors. No app remount or
  changes to existing route behavior.

## Checks

Theme/UI builds, 10 AppLayout/UI/class merge unit tests and 7 primitives
tests after explicit shape addition; all scoped lint passed. Focused
production independent fixture browser geometry script PASS (desktop,
RTL, compact and 200%/forced); shell desktop PASS, compact final PASS.
Core/Containers builds PASS; Core budget JS 145.9/150 KiB, CSS 15.5/40,
fonts 73/150 gzip. Actual Chromium 156.0.8078.79.

Reproduce: build theme/UI and SDK, build the existing geometry fixture
and serve on loopback (see prior geometry evidence); run
`GEOMETRY_FIXTURE_URL=http://127.0.0.1:4194 node packages/ui/test/geometry-polish.mjs /tmp/polish`.
For shell, build Containers and `npm run build:budget -w @usecloud/core-frontend`;
run `visual-polish-shell.spec.ts` desktop/compact with system Chromium and
production Vite preview. Set `USECLOUD_VISUAL_POLISH_EVIDENCE` for captures.

This is foundation and shell evidence, not final B2 consumer acceptance or
owner visual approval. No actual signed install/update, full integrated
matrix or physical device tested. Existing exploratory generic Radix
keyboard/modal caveat is outside this geometry pass.
