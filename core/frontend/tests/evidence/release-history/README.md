# Release decision history

Chromium 156.0.8078.79 on the production frontend build, synthetic HTTP responses only. These are review captures, not visual baselines.

- Before — `3cdb6b7b2e78d33f331926a23209bbe955f73f96`, open Store → Recipes → Local archives → Review releases, then find the exact synthetic release with revision 2.
- After — same selection in the accompanying patch, then press Decision history. Narrow, compact, medium and desktop are 320×844, 390×844, 768×1024 and 1440×900. Both themes use reduced motion.
- Root200 changes the root font size. Zoom200 uses the actual Chromium zoom preference at physical width 320 (160 CSS pixels, device pixel ratio 2). Forced variants emulate forced colors. The dialog scrolls when enlarged.
- Revoked and older show the first and second pages of a separate 22-event record. Unavailable shows a failed second page without residual events. Stale shows the explicit refresh required after HTTP 409.

The Playwright cases in `tests/store-history.cases.ts` run through `tests/store-recipes.spec.ts`. Keyboard and dialog axe checks run before forced-color emulation. No real archive, trust decision or installation was performed.

Verify the PNGs with `sha256sum -c SHA256SUMS` from this directory.
