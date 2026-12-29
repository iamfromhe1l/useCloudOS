# Narrow Settings and Backup

Chromium 156.0.8078.79, production builds, synthetic data. Before `e0abf4af82775a253c9be727156a95db8b79fd1b`, after `39a8ce74b1dd224fc17de49739171475e7df4b00`. Each filename includes phase, profile, color scheme and state. The long filename is an additional keyboard test on the candidate.

- **root** — 320 × 844 with the document root at 200%.
- **forced** — same viewport and root size with forced colors.
- **zoom** — 390 × 844 with Chromium's actual default page zoom set to 200%. Measured width 195 CSS pixels.
- **desktop** — 1440 × 900 at 100%. Appearance and Download pairs match byte for byte. Network differs only in the final digit of the displayed preview port (5441 versus 5442), an 8 × 12 pixel region in each theme.

Motion reduced. Open Settings → Appearance, then select Network with Enter. In Backup choose Restore → fixture date → Scans and focus Download for Receipt.pdf. In the 320px dark example, Chromium text ranges for the selected tab changed from 101 + 68 px on two lines to 168 on one. The heading changed from 227 + 25 to 210 using the title role. Download changed from 125 + 18 to 143 at unchanged 32px text.

Verify from this directory with `sha256sum -c SHA256SUMS`. These captures are review evidence only. No comparison baselines were replaced.

## Interaction heading

The four Interaction captures compare `de5556bf6a6143f674934187fbc8effe7b95b864` with the synchronized production build `89121ac55224b12b39ef8f9080943cd99661d577` on main `8c87cccb914e26c2be2dd1ff125bb50350062da8`. Select Accessibility with Enter at 320 × 844 and 200% root text. The original 36px title split across two text rectangles (158 and 21px). Adaptive inline padding provides 206px for the 179px word without changing the font size. At 390 and 1440px default size, the heading retains its 18px font and available widths of 308 and 450px respectively.
