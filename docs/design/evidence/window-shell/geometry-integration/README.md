# Shell geometry integration

Exact application/shell source checkpoint , from D's
and reviewed shared candidate
. Actual Chromium 156.0.8078.79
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

> @usecloud/core-frontend@0.0.0 build:budget
> npm run build && node scripts/check-bundle-budget.mjs

> @usecloud/core-frontend@0.0.0 build
> tsc -b && vite build

vite v8.3.4 building client environment for production...
transforming...
✓ 441 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html 1.28 kB │ gzip: 0.57 kB
dist/assets/jetbrains-mono-vietnamese-wght-normal-Bt-aOZkq.woff2 7.50 kB
dist/assets/jetbrains-mono-greek-wght-normal-Bw9x6K1M.woff2 9.00 kB
dist/assets/roboto-flex-vietnamese-wght-normal-AVFfiTln.woff2 9.77 kB
dist/.vite/manifest.json 10.24 kB │ gzip: 1.40 kB
dist/assets/roboto-flex-cyrillic-ext-wght-normal-CVcCQn0y.woff2 10.39 kB
dist/assets/roboto-flex-greek-wght-normal-DeN4rzfy.woff2 11.43 kB
dist/assets/jetbrains-mono-cyrillic-wght-normal-D73BlboJ.woff2 12.10 kB
dist/assets/jetbrains-mono-latin-ext-wght-normal-DBQx-q_a.woff2 15.19 kB
dist/assets/roboto-flex-cyrillic-wght-normal-BJ-nQEdz.woff2 15.65 kB
dist/assets/roboto-flex-latin-ext-wght-normal-gysdOMcS.woff2 23.48 kB
dist/assets/roboto-flex-latin-wght-normal-n-dP9qr2.woff2 34.32 kB
dist/assets/jetbrains-mono-latin-wght-normal-B9CIFXIH.woff2 40.40 kB
dist/assets/WallpaperSelector-I8LKH_m6.css 0.68 kB │ gzip: 0.38 kB
dist/assets/control-center-CGO6sf26.css 2.48 kB │ gzip: 0.88 kB
dist/assets/store-CxKy-zCX.css 2.50 kB │ gzip: 0.89 kB
dist/assets/settings-CqnYEDnW.css 4.66 kB │ gzip: 1.31 kB
dist/assets/home-70dhaqWC.css 10.70 kB │ gzip: 2.67 kB
dist/assets/index-GIGb-dVy.css 63.95 kB │ gzip: 15.28 kB
dist/assets/storage-DfypV7Js.js 0.15 kB │ gzip: 0.14 kB
dist/assets/notification-DGAVgsuK.js 0.18 kB │ gzip: 0.17 kB
dist/assets/not-found-CJswGfRY.js 0.46 kB │ gzip: 0.30 kB
dist/assets/lib-DSoaUGLw.js 0.71 kB │ gzip: 0.41 kB
dist/assets/system-CDugEG_s.js 1.00 kB │ gzip: 0.52 kB
dist/assets/ResourcePopover-oC5ajILR.js 1.12 kB │ gzip: 0.58 kB
dist/assets/preload-helper-BLdHbfdN.js 1.51 kB │ gzip: 0.79 kB
dist/assets/DockApplicationMenu-JY_TzTN9.js 1.67 kB │ gzip: 0.70 kB
dist/assets/WallpaperSelector-C11e4LIa.js 1.70 kB │ gzip: 0.81 kB
dist/assets/control-center-Qi3K_3jY.js 2.01 kB │ gzip: 0.93 kB
dist/assets/application-CNyXu7nx.js 4.00 kB │ gzip: 1.91 kB
dist/assets/ControlCenterContent-BO4ncwM_.js 4.29 kB │ gzip: 1.59 kB
dist/assets/selection-BZJKE3YP.js 8.50 kB │ gzip: 3.15 kB
dist/assets/home-DKmf32p9.js 12.31 kB │ gzip: 3.98 kB
dist/assets/dist-1ovEfi4k-BExiRWsy.js 12.63 kB │ gzip: 4.52 kB
dist/assets/store-BlN5ey_g.js 48.13 kB │ gzip: 13.68 kB
dist/assets/overlays-Bc1CKSNz.js 51.83 kB │ gzip: 14.05 kB
dist/assets/settings-CP__Ef20.js 52.93 kB │ gzip: 16.45 kB
dist/assets/material-color-utilities-Bz9SnznM.js 103.62 kB │ gzip: 24.58 kB
dist/assets/ui-BfWP3sVg.js 131.99 kB │ gzip: 43.05 kB
dist/assets/dist-B1z43Vbc.js 152.74 kB │ gzip: 47.34 kB
dist/assets/index-BrRtc32G.js 340.00 kB │ gzip: 106.51 kB

✓ built in 544ms
initialJS: 145.4 KiB gzip/transfer budget 150 KiB
initialCSS: 14.9 KiB gzip/transfer budget 40 KiB
localeFonts: 73.0 KiB gzip/transfer budget 150 KiB; run
desktop/compact and
compact in Playwright. Local proof used
the standard fixture tests with Chromium executable /usr/bin/chromium and
Vite preview on loopback port 4187, instead of the default dev server.
Set for screenshots. Measurements capture
actual RAF samples and item geometry. The earlier evidence directories remain
unchanged. Full integrated CI, second seed, signed install/update, and owner
visual acceptance not run.
