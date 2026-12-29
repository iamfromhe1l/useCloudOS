# Backup · compare the visible page with Shared

Chromium 156.0.8078.79, Core shell → Backup → Restore → Backup date → Scans. The production frontend was built with Vite and loaded by the existing nested snapshot fixture. All HTTP data are synthetic. No real snapshot, server comparison, content read, or restore was performed.

- Desktop 1440 × 900, compact 390 × 844, dark and light.
- `before.png` uses the unmodified build from fcd2e597484a3c2c229bf95555d32bf93292bc0c, calling `openSnapshot(page, theme)` with an eligible revision, then `page.screenshot` with animations disabled. The same entry path and fixture are used after the change.
- `nested-compare.pw.ts` records initial (zero comparison requests), result (one changed and one same size), root200 (200% root text), and denied (403 on explicit refresh with prior sizes cleared). It checks keyboard focus, axe WCAG A/AA, horizontal fit, legacy fallback, cancellation and navigation.
- `nested-compare-zoom.pw.ts` records zoom200 using full Chromium page zoom at 200%, with measured CSS viewport widths of 720 and 195. The first changed size is in view. Tab proceeds to the existing selection checkbox.
- Review evidence only. No baseline changes. The protected gateway and real backend contract still require a separate integration run.
