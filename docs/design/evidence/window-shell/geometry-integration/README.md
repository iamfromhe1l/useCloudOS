# Shell geometry integration

Exact application/shell source checkpoint `a1544231eb25ffbf54ce2c0ed17b5302a4790b89`, from D's
`5f7a6b99c5f008e6fa9ca638138e0f25d99e8854` and reviewed shared candidate
`cf3fd0b9db01bfc331e39080e5a9a439688456a9`. Actual Chromium 156.0.8078.79
on the built Core preview with existing synthetic Containers fixture. No real
host calls, installation, consumer changes, or published versions.

- 2560 × 1440 normal and maximized: baseline first frame jumped from
  1760px to 2524px; restore snapped 2560px to 1760px. Final first frame stays
  at the endpoint, with multiple interpolated insets/radii in both directions;
  no transform, remount, fullscreen API or route change. Search value and the
  live input node survive. Reduced motion changes immediately; actual keyboard
  Enter/Space focus stays on window control. D's Dock hides on maximize and
  reappears on restore, unchanged.
- 390 × 844 compact: normal radius 20px, Home launcher and Control Center hit
  targets 44px; visible Home glyph 20px. At 200% text both targets are 56px,
  glyph 24px, Home name remains readable, no bar overflow/section overlap.
  Dock actual outer/inner radii 20/15px with 5px inset including border,
  40/31px with 9px at 200%. D's keyboard Dock End/arrow and label fit pass.
  Existing blur removed under forced colors and persisted reduced transparency.
- Two inherited shell test-only TypeScript errors at D's checkpoint were
  corrected without changing test assertions. Core production build/budgets
  passed (JS 145.4/150, CSS 14.9/40, fonts 73/150 KiB gzip). Containers build
  and scoped lint passed. Targeted wide/compact tests PASS, existing compact
  Dock 200% test PASS.

Reproduce from repository root: build shared packages, Containers and
`npm run build:budget -w @usecloud/core-frontend`; run
`shell-geometry-integration.spec.ts` desktop/compact and
`compact-dock.spec.ts --grep '200%'` compact in Playwright. Local proof used
the standard fixture tests with Chromium executable /usr/bin/chromium and
Vite preview on loopback port 4187, instead of the default dev server.
Set `USECLOUD_SHELL_GEOMETRY_EVIDENCE` for screenshots. Measurements capture
actual RAF samples and item geometry. The earlier evidence directories remain
unchanged. Full integrated CI, second seed, signed install/update, and owner
visual acceptance not run.
