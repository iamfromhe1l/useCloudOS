# Store keyboard focus after installation

Real Chromium 156.0.8078.79, local Vite shell, synthetic OCI Fixture only. No Engine or account. These are review captures, not visual baselines.

- **Before** — production tree `94641e394ad8d830903768e776d819ffad90e033`, with the new delayed-delivery test only (red checkpoint `c5c4d2941c93fc0358e8835ac23423a2b19184fb`). All four list cases failed on Manage focus. The ring remains on the app identity. On compact, Manage is partly below the fold.
- **After** — `89115f7ba2c792b847013afe384244be0297539f`. The ring moves to Manage and the window scrolls it into view. Pair `before-` and `after-` by dark/light and desktop (1440×900) or compact (390×844).
- **Zoom** — same after source and list scenario with a temporary persistent Chromium profile. Selected 200% in chrome://settings/appearance before navigation. Observed inner widths and document scroll widths agree at 720 and 195 CSS px (DPR 2). No font override. The action remains visible in all four captures.

From Store, use Enter on Install and on the permission confirmation. The test holds the registry response following the sole POST, then holds Query notifications independently. On closing, the existing details button (or visible detail card) owns focus. Release notifications. Manage must be visible, in the viewport and focused before and after axe. In the manual navigation case Shift+Tab and Tab relinquish the handoff even though focus returns to the original button.

Run from core/frontend with Playwright Chromium and built workspace packages:

```sh
npm run visual:test -- tests/store-oci-install.spec.ts --project=compact --project=desktop --grep 'Late Manage focus|Detail focus|Keyboard left fallback'
```

The test-only scheduler restores the library default on release. Production does not delay, poll, refetch or submit on behalf of focus restoration.
