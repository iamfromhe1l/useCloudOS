# Backup · Expressive review

Except for the four standalone Activity root-text probes described below, captures use the actual Backup bundle hosted at `/apps/backup` in Core, Chromium 156.0.8078.79 and synthetic HTTP responses. No real data, repository, drive or live recovery. These are review captures only. The canonical visual comparison files and thresholds have not changed.

## Review order

1. Compare matching filenames in `before/` and `after/` for setup, trial overview, restore, activity and settings at 390×844 and 1440×900 in both themes. Baseline sources are `b8a551777c5cb1077b5bb3b63c8cf86d2a937e3e` plus a test fixture correction. The earlier draft is preserved in Git at `d73def6edd7f9a1ead16890ba0028f986f506c30`.
2. Inspect the same five views at 768×1024 and 1920×1080 in `after/`. The compact navigation keeps its four named actions on one line at 390px. The plan facts form two pairs on tablet. Wide settings group schedule and retention above repository checks.
3. Check loading, denied, preview, first, confirmed, unconfirmed, stale and readiness. A completed job does not establish recovery. A successful trial in these fixtures only establishes readability and file size on the tested server.
4. `snapshot/` shows nested copy editing, preview, creation and uncertain outcome in compact dark, then metadata comparison and denial in compact light. Denial follows text enlargement. No automatic replay or file content comparison.
5. `accessibility/` separates Chromium page zoom via browser appearance settings (200%) from root font scaling (200%). Forced colors captures include keyboard focus with enlarged root text. Reduced focus uses both reduced motion and reduced transparency, with Tab from the source input. At 195 effective CSS pixels the selected restore time wraps below the native picker. Some zoom captures scroll the section title into view to show the controls.

## Magnification and selection

- The four populated readiness captures show two plans called Household records. The complete IDs differ only at the end. The plan picker uses a native select with a wrapping visible value. The keyboard test switches plans with Arrow Down and checks focus, value and fit. At 390px, browser zoom 200% leaves 195 CSS pixels. Forced colors with 200% root text are a separate check.
- The four compact Activity captures named `*-activity-*-root200.png` use the standalone Activity harness with DejaVu Sans for a wider text stress test. At 390px with 200% root text the filter value has 246 CSS pixels instead of 198. On the previous draft the unchanged word-fit check failed for “Unknown or unconfirmed”. Both it and “Scheduled backup” fit in both themes after reducing nested padding. The standard eight-profile Activity run uses the original script and default fonts.

## Provenance

All after, snapshot and accessibility images here were captured from integrated revision `a48169ba9811d67f51dad41ead32ad1a9a5ffdda`, including the new Core shell from `0df7036f3dacca6f2449f4fa43457d6124be6ea9`. The old shell appears only in before. Changes outside the application window are from the independent shell migration.

The acceptance captures use `../surfaces.pw.ts`, `../overview-refinement.pw.ts` and `../nested*.pw.ts`. Supplemental tablet, wide, zoom and intermediate state captures use the same synthetic plan and Core test helpers. For loading and denied, the harness held a catalog GET, then returned 403 and activated Retry by keyboard. The preview uses a synthetic path only. The keyboard focus shot checks reduced motion and transparency using the browser's emulated media settings.

Verify file integrity with `sha256sum -c SHA256SUMS` here. Run the Backup acceptance Playwright config from the repository root after building shared dependencies and Backup. The protected gateway and database bridge is a separate CI check.
