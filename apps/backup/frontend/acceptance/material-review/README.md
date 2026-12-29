# Backup · Expressive review

All captures use the actual Backup bundle hosted at `/apps/backup` in Core, Chromium 156.0.8078.79 and synthetic HTTP responses. No real data, repository, drive or live recovery. These are review captures only. The canonical visual comparison files and thresholds have not changed.

## Review order

1. Compare matching filenames in `before/` and `after/` for setup, trial overview, restore, activity and settings at 390×844 and 1440×900 in both themes. Baseline sources are `b8a551777c5cb1077b5bb3b63c8cf86d2a937e3e` plus a test fixture correction. The earlier draft is preserved in Git at `d73def6edd7f9a1ead16890ba0028f986f506c30`.
2. Inspect the same five views at 768×1024 and 1920×1080 in `after/`. The compact navigation keeps its four named actions on one line at 390px. The plan facts form two pairs on tablet. Wide settings group schedule and retention above repository checks.
3. Check loading, denied, preview, first, confirmed, unconfirmed, stale and readiness. A completed job does not establish recovery. A successful trial in these fixtures only establishes readability and file size on the tested server.
4. `snapshot/` shows nested copy editing, preview, creation and uncertain outcome in compact dark, then metadata comparison and denial in compact light. Denial follows text enlargement. No automatic replay or file content comparison.
5. `accessibility/` separates Chromium page zoom via browser appearance settings (200%) from root font scaling (200%). Forced colors captures include keyboard focus with enlarged root text. Reduced focus uses both reduced motion and reduced transparency, with Tab from the source input. At 195 effective CSS pixels the selected restore time wraps below the native picker. Some zoom captures scroll the section title into view to show the controls.

## Provenance

The revision `c329151838b932684db1841c0d75170721509e33` supplies the desktop and compact acceptance captures using `../surfaces.pw.ts`, `../overview-refinement.pw.ts` and `../nested*.pw.ts`. The final CSS-only plan facts adjustment `17bb1574e6c228d4b5864969256c0d4a078fff2b` supplies the tablet views and leaves the desktop, large and compact grids unchanged. Supplemental captures use the same synthetic plan and Core test helpers, with a held catalog GET followed by 403 and keyboard retry for the initial failure. The large and supplemental captures include intermediate builds with identical layout for those states. No older narrow restore capture was used for the new date treatment.

Verify file integrity with `sha256sum -c SHA256SUMS` here. Run the Backup acceptance Playwright config from the repository root after building shared dependencies and Backup. The protected gateway and database bridge is a separate CI check.
