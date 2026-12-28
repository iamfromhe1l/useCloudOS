# Home shortcuts at doubled root text

Chromium 156.0.8078.79 on the actual Home route with synthetic Files and Backup installations. Base 71d8c984ab3fd9718b21d1db50214e1d7c7bc737. Desktop 1440×900 and compact 390×844 in dark and light.

- **normal** — 100% root font size. Each before/after pair matched byte for byte, so only one copy is stored.
- **before** and **after** — 200% CSS root font size. This tests text reflow, not native browser zoom. Keyboard focus is on Open Backup.

| Viewport | Files title lines | Backup title lines | Horizontal overflow | Backup client height |
| -------- | ----------------- | ------------------ | ------------------- | -------------------- |
| Compact  | 6 → 1             | 9 → 1              | 0 → 0 px            | 1492 → 408 px        |
| Desktop  | 11 → 1            | 10 → 1             | 18 → 0 px           | 3045 → 446 px        |

The [browser test](../../../../core/frontend/tests/home-shortcut-reflow.spec.ts) measures both shortcuts, exercises a longer synthetic label after capture, then opens Household archive and activates the remaining Backup link by keyboard. The Files shortcut intentionally disappears while the archive is open. The test checks both route targets, shell geometry and serious/critical axe findings. Local review only. No canonical snapshot changes.
