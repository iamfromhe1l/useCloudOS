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

## Browser without Web Crypto

The two dark no-crypto frames use the UI on d71ed317cb73d017b1f3d2b2f58509899ac1b4bc with crypto.subtle unavailable in the Chromium fixture. No remote LAN was used.
Folder snapshot copies require local checksum verification. TAR and direct download links remain available. The single-file transfer is separately covered by a unit test without Web Crypto.

## Existing acceptance failures

[Original selector output](base-overview.txt) records the isolated control run at d71ed317cb73d017b1f3d2b2f58509899ac1b4bc with the original frontend, config and tests. Frontend files are identical to e65dea8b8e659bd41f1cbdcca3201acc74611a56. Four strict locators match two Last known labels and four Trial passed locators time out. Both findings also reproduced on the candidate. No thresholds or legacy assertions changed. The control server logged local font path warnings for a symlinked dependency directory. These failures concern DOM text count and presence.

## Interrupted create and selection changes

The uncertain and interrupted frames come from the UI fix on 8535be4e892241774f0191ce680001185df4e4a0. The other frames retain their original provenance. These tests use the same built Backup entry with synthetic HTTP interception.

On 16bc0df0b3f2644d7206cc3405f0173a61679e88 the compact date-change test failed twice. Removing the selected date during a held read lost the stopped message. Removing it during a held create lost the Files warning. The intervening bridge commit changed no Backup UI inputs.

The regression tests hold an entry GET or a Files create POST before changing selection. They also rotate the revision via the next state poll and switch plans. The interrupted write cases observe exactly one create, remove the old confirmation and retain a visible warning. The interrupted GET case observes zero creates. A lost response also blocks a fresh review until acknowledgement. The app retains no path or file contents in this notice. Closing the app or replacing the authenticated session discards it.
