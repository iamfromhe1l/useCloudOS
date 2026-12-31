# Optional Store setup

Production Vite builds with synthetic HTTP fixtures, Chromium 156.0.8078.79.
No packages were installed. A test handler accepted one explicit confirmation
and returned a synthetic registry entry. No live account or database was used.

- `store-profile-preview.spec.ts` captures Family choices and the plan on
  fc7532a3dc185c02f527fa4428802b95ba1f1f1b (before) and this change (after).
- `store-guided-setup.spec.ts` captures review, next suggestion after Files,
  and an independent newer-version review. Compact is 390×844, medium 768×1024,
  desktop 1440×900, small 320×844. Root doubles the root font at 320.
  Zoom uses the browser’s 200% setting at 320, verified at 160 CSS pixels.
  Forced colors are captured with zoom after returning to the plan.

Run the two specs against the built frontend and verify `sha256sum -c SHA256SUMS`
in this directory. These captures are review evidence, not visual baselines.
