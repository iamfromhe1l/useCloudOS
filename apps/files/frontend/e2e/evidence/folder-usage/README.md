# Shared folder size

Chromium 156.0.8078.79, 1440×900 and 390×844, light and dark. The Files app is mounted via the existing Vite fixture with read-only Shared access. Playwright intercepts all Files API requests with synthetic data. These frames do not certify a real scan, Core gateway, filesystem permissions, or physical storage usage.

The before frames were captured on e65dea8b8e659bd41f1cbdcca3201acc74611a56 before editing the frontend. Use the same fixture and the open helper in folder-usage.spec.ts, then capture after Details opens with Close focused. The after frames show idle, a complete logical size, a limit response with no totals, CSS root text at 200%, and actual Chromium 200% zoom. The last case uses a longer synthetic name and verifies a viewport of 195 or 720 CSS pixels.

From apps/files/frontend with locked dependencies and Chromium available:

```sh
USECLOUD_CHROMIUM=/usr/bin/chromium npx playwright test -c playwright.ds3-files.config.ts folder-usage
(cd e2e/evidence/folder-usage && sha256sum -c SHA256SUMS)
```

The measurement starts only on explicit activation. The test covers cancellation, retry, hidden mode, revocation, changing selection, keyboard navigation to a child, and reflow without a repeated read. Axe checks the app in idle, completed and enlarged-text states. Production integration remains pending the backend contract.
