# Expressive foundation: real Home entry, synthetic data

Before: `a013aa2acfc861a84286da6e7664082d38474cca`.
After: the commit containing this evidence. Actual production frontend build
via Vite preview bound to loopback, Playwright using preinstalled system
Chromium; fixture from `visual-polish-home.spec.ts`, no real host or app operations.
Desktop 1440×900, compact 390×844, Moss seed, light/dark.
No generated screenshots or mocks of the rendered UI.

- Before and after: 4/4 tests, screenshots, serious/critical axe pass.
- Final compact: 200% root font size, forced colors, reduced motion, no document
  overflow, meter and shortcut visible, serious/critical axe pass. Tab focus present.
- Targeted DashboardPage: 7/7; shared primitives: 8/8.
- Production build budget: initialJS 146.1/150 KiB gzip, initialCSS 15.7/40,
  fonts 73.0/150. Baseline initialJS 145.9 KiB.
- Commands: `npm run build -w @usecloud/theme`, `npm run build -w @usecloud/ui`,
  `npm run build:budget -w @usecloud/core-frontend`,
  `npm run test -w @usecloud/core-frontend -- src/pages/home/DashboardPage.test.tsx`,
  `npm run test -w @usecloud/ui -- test/primitives.test.tsx`.
- Chromium run: existing Playwright config, desktop + compact projects only,
  `testMatch: 'visual-polish-home.spec.ts'`, `launchOptions.executablePath:
'/usr/bin/chromium'`, `baseURL: 'http://127.0.0.1:4195'`, Vite preview
  `--host 127.0.0.1 --port 4195 --strictPort`, API proxy sentinel localhost:9.
  One worker. Missing default Playwright executable was resolved by local
  system Chromium (no download).
- Shared test confirms native link/button Tab order; Home checks actual focus,
  not a full app navigation matrix. Signed install/upgrade, real host operations,
  external app rendering and full integration review: NOT RUN (out of scope).

The focal metric is real available/total storage, not a backup status.
The original wallpaper, palette, icon glyphs and app registry remain unchanged.
The compact view preserves all five installed launchers with visible labels.
