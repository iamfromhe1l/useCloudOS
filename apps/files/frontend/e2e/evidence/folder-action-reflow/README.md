# Shared folder actions at enlarged scale

Chromium 156.0.8078.79, Files Playwright read-only fixture, synthetic Projects folder. Open Actions for Projects → Details with Enter. Tab from Close to Calculate size and then Download folder. Each PNG centers the focused button. No scans or downloads are needed for these captures.

- Before — `2129b6741fd152818145a2d6ef871072762250dc`. Both first words split in all four cases. The same probe failed on parent `36c72de37986e4d4a59bbf12c1ed66d357379cf2`.
- After — same base with this change. SHA-256 of the CSS and test patch (`git diff --binary` with the default index abbreviation) is `6f31c5e89cc91cf417efb095f9edba3e9b5a9a733c19e5cb61d5d48858bd746f`.
- Root — 320 × 844 viewport, document font size 200%. Zoom — same viewport, Chromium Appearance page zoom 200%, measured inner width 160 CSS px. Both themes pass the word rectangle, keyboard focus and horizontal fit checks in `folder-usage-zoom.spec.ts`.

These captures are diagnostic evidence only. Verify with `sha256sum -c SHA256SUMS` in this directory.
