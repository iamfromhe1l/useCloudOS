# Home shortcuts at doubled root text

Chromium 156.0.8078.79 on the actual Home route with synthetic Files and Backup installations. Base 71d8c984ab3fd9718b21d1db50214e1d7c7bc737. Desktop 1440×900 and compact 390×844 in dark and light.

- **normal** — 100% root font size. Each before/after pair matched byte for byte, so only one copy is stored.
- **before** and **after** — 200% CSS root font size. This tests text reflow, not native browser zoom. Keyboard focus is on Open Backup.

| Viewport | Files title lines | Backup title lines | Horizontal overflow | Backup client height |
| -------- | ----------------- | ------------------ | ------------------- | -------------------- |
| Compact  | 6 → 1             | 9 → 1              | 0 → 0 px            | 1492 → 408 px        |
| Desktop  | 11 → 1            | 10 → 1             | 18 → 0 px           | 3045 → 446 px        |

The [browser test](../../../../core/frontend/tests/home-shortcut-reflow.spec.ts) measures both shortcuts, exercises a longer synthetic label after capture, then opens Household archive and activates the remaining Backup link by keyboard. The Files shortcut intentionally disappears while the archive is open. The test checks both route targets, shell geometry and serious/critical axe findings. Local review only. No canonical snapshot changes.

## Original 100% capture pairs

The before run used 71d8c984ab3fd9718b21d1db50214e1d7c7bc737 with the probe in `home-setup.spec.ts`. The after run used the extracted `home-shortcut-reflow.spec.ts` on the tree published as a5ac9c55c637bab7514237cab7c999e2c65d87c8. Both used the same synthetic registry, Chromium build and viewport. With the archive closed, Tab from its summary through Files to Backup, set the root font size to 100%, center Backup and capture with animations disabled before changing text scale or injecting a long label.

Each column below was hashed independently from the original Playwright output (`<theme>-100.png`). The raw before and after bytes also matched each other and the stored copy directly. To check either digest run `sha256sum normal/*.png` in this directory. The identical pairs are stored once.

| Stored PNG        | Before SHA-256                                                     | After SHA-256                                                      |
| ----------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------ |
| compact-dark.png  | `4473b8828f8284684db237252e00acf04572acd539f72e7bbdf69bc3c4a3555f` | `4473b8828f8284684db237252e00acf04572acd539f72e7bbdf69bc3c4a3555f` |
| compact-light.png | `6af0cba434d39c8eb880369b0926eeb6d6cfb4e1844b927cbe399a847eebc07c` | `6af0cba434d39c8eb880369b0926eeb6d6cfb4e1844b927cbe399a847eebc07c` |
| desktop-dark.png  | `94d66be04c19f5cf571a95b5224a45d69774f0157ea7aa3963e38d4d609cae2a` | `94d66be04c19f5cf571a95b5224a45d69774f0157ea7aa3963e38d4d609cae2a` |
| desktop-light.png | `7a47c4c01feb319875f08ca431b1ad11d195b5ea6790cc0e2efb6e0cebce31f1` | `7a47c4c01feb319875f08ca431b1ad11d195b5ea6790cc0e2efb6e0cebce31f1` |
