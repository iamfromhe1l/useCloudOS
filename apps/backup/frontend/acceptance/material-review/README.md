# Backup · Expressive review

All captures use the actual Backup bundle hosted at `/apps/backup` in Core, Chromium 156.0.8078.79 and synthetic HTTP responses. No real data, repository, drive or live recovery. These are review captures only. The canonical visual comparison files and thresholds have not changed.

## Review order

1. Compare matching filenames in `before/` and `after/` for setup, trial overview, restore, activity and settings at 390×844 and 1440×900 in both themes. Baseline sources are `b8a551777c5cb1077b5bb3b63c8cf86d2a937e3e` plus a test fixture correction. The earlier draft is preserved in Git at `d73def6edd7f9a1ead16890ba0028f986f506c30`.
2. Inspect the same five views at 768×1024 and 1920×1080 in `after/`. The compact navigation keeps its four named actions on one line at 390px. The plan facts form two pairs on tablet. Wide settings group schedule and retention above repository checks.
3. Check loading, denied, preview, first, confirmed, unconfirmed, stale and readiness. A completed job does not establish recovery. A successful trial in these fixtures only establishes readability and file size on the tested server.
4. `snapshot/` shows nested copy editing, preview, creation and uncertain outcome in compact dark, then metadata comparison and denial in compact light. Denial follows text enlargement. No automatic replay or file content comparison.
5. `accessibility/` separates Chromium page zoom via browser appearance settings (200%) from root font scaling (200%). Forced colors captures include keyboard focus with enlarged root text. Reduced focus uses both reduced motion and reduced transparency, with Tab from the source input. At 195 effective CSS pixels the selected restore time wraps below the native picker. Some zoom captures scroll the section title into view to show the controls.

## Provenance

All after, snapshot and accessibility images here were captured from integrated revision `d9537936b329ecf5c7bbdb3c1c690a7e368f2450`, including the new Core shell from `0df7036f3dacca6f2449f4fa43457d6124be6ea9`. The old shell appears only in before. Changes outside the application window are from the independent shell migration.

The acceptance captures use `../surfaces.pw.ts`, `../overview-refinement.pw.ts` and `../nested*.pw.ts`. Supplemental tablet, wide, zoom and intermediate state captures use the same synthetic plan and Core test helpers. For loading and denied, the harness held a catalog GET, then returned 403 and activated Retry by keyboard. The preview uses a synthetic path only. The keyboard focus shot checks reduced motion and transparency using the browser's emulated media settings.

Verify file integrity with `sha256sum -c SHA256SUMS` here. Run the Backup acceptance Playwright config from the repository root after building shared dependencies and Backup. The protected gateway and database bridge is a separate CI check.
