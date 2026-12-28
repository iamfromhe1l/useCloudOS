# Shared folder export · UI evidence

Chromium 156.0.8078.79 in the cloud, synthetic read-only Files fixture. The frontend tree on 228a59a057bd9393e0f3a2baedcb27fdfa1ee57f matches the starting frontend on a1d8520efd82258a6d27ff57b07d15a0d06a27ce. No real files, gateway, or server are represented.

- Desktop 1440 × 900 and compact 390 × 844, dark and light. Open Actions for Projects → Details → Download folder with Enter.
- `folder-export.spec.ts` records scope before any POST, changed after 409, ready after a separate explicit request including hidden items, and root200 after changing only root font size. It checks keyboard focus, axe, reflow, the exact request bodies, and the bytes of a separate user-initiated save.
- `zoom200.png` comes from a separate local Playwright probe using the full Chromium persistent context from `folder-usage-zoom.spec.ts` with the same fixture and entry path. Set Page zoom in chrome://settings/appearance to 200% before navigation, assert innerWidth 720 or 195, Tab from Close to Prepare ZIP, scroll into view, capture, check horizontal fit and axe, Escape back to Download folder. Captured before request, before additional ZIP decoder guards with no visual changes.
- These are review images only. Existing visual baselines and thresholds remain unchanged.
