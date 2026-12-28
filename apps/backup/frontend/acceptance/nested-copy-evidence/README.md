# Restore a file from a folder snapshot

The before frames use the original Backup frontend at e65dea8b8e659bd41f1cbdcca3201acc74611a56.
The after frames use this change built against the entry-copy contract at a605068482dc8740fab5452434dbe81ca1c94390.
Both use the actual Core /apps/backup entry and a synthetic Family documents plan.
Chromium 156.0.8078.79 rendered desktop 1440×900 and compact 390×844, dark and light.
The system clock can differ. These are review captures only.

From the frontend directory run `npm run build`, then
`USECLOUD_CHROMIUM=/usr/bin/chromium npx playwright test -c acceptance/playwright.config.ts 'nested-(before|copy|zoom)\.pw\.ts' --workers=2`.
The before spec on the new bundle also checks older responses without entryCopyPoints.
For the original frames serve the base bundle with that spec.
Use the generated per-test output PNGs. Run `sha256sum -c SHA256SUMS` here to verify the saved images.

- Restore → Backup date → Scans → Receipt.pdf. The row action is independent of TAR selection.
- Edit and preview show an existing Shared folder and a distinct name. Preview carries no file bytes.
- Confirm checks the revision-bound GET, byte count and prefixed transfer SHA-256 before the Files create request. This requires Web Crypto. A 201 confirms creation.
- Tests cover denied preview, collision, changed snapshot, revoked read, invalid checksum and an interrupted create. Check Files before retrying an uncertain result.
- Enter, Space, Tab, input focus and return to the row are exercised. Axe checks serious and critical violations on the normal workflow including root200 (CSS root text). Zoom200 uses the actual Chromium appearance setting with 195 or 720 CSS pixels.

All app HTTP data and writes are intercepted fixtures. No real backup, storage, restore or gateway integration is asserted.
