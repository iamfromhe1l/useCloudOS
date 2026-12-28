# Syncthing · Store review

Store → Recipes → Explore projects → Syncthing. The administrator presses **Check evidence** to read one offline snapshot. A linked SLSA descriptor does not establish what its unread statement says. Installation, layout and peer traffic remain blocked. The proposed folder would need explicit write authorization. Sync can propagate deletions.

## Browser evidence

Chromium 156.0.8078.79, cloud Vite server, reduced motion, synthetic session and HTTP routes. No live registry, device, image, statement, install or transfer. These are full viewport captures, separate from strict visual baselines.

- **before** was captured on `ab6778c9a6b2c46654ba46758f1afd906c464f19` before frontend edits. The local harness opened Recipes, expanded Syncthing and brought the GitHub source link into view without following it.
- **entry**, **checked**, **technical**, **error** and **root200** use this commit's frontend. Run `npm run visual:test -- tests/store-recipes.spec.ts --project compact --project desktop -g "Syncthing offline evidence"` in core/frontend. The synthetic JSON follows [the protected API example](../../../../core/backend/internal/platform/syncthing.md). Error shows a 503 after a successful check. Retry and Escape restore the entry action.
- **root200** sets the document root font size to 200%. **zoom200** uses an isolated Chromium profile per test, selects 200% under browser appearance before opening Store, then scrolls to Storage layout. The local harness asserted DPR 2, no horizontal overflow, technical disclosure and Escape focus return. The 390×844 and 1440×900 windows measured 195×422 and 720×450 CSS pixels.
- Dark and light files use the same viewport names throughout. Verify raw PNGs with `sha256sum -c SHA256SUMS` here.

The Storage browser selector runs the registered Store Recipes cases. The synthetic tests cover exact GET, retry, malformed claims, denial, role and session changes. They do not certify the separate protected backend bridge.
