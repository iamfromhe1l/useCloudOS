# Check an inventory against a restore point

1. Save the original JSON from **Settings → Apps → Prepare migration checklist**. Keep it private. It may identify apps and their versions.
2. Open Backup over HTTPS. Select a plan, then **Restore → Backup date → Recovery kit → Check app inventory**. Choose the original inventory. Check missing fields and the date before saving the metadata report.
3. Keep the report and inventory separately from the NAS. After reopening Backup, select the same plan and point, choose the inventory again and use **Check saved report**. A different selection, changed inventory or unsupported report cannot match. If they disagree, check the original files before saving anything new.
4. Review listed versions in Store. Export application data and platform settings separately where supported. Keep the existing recovery instructions, a complete matching repository copy outside this NAS and the password separately. Test recovery on a trusted second machine.

A match checks consistency only. Anyone with the inputs could recreate the report. It proves neither authorship nor that this inventory existed at backup time. It does not check the Markdown guide, inspect repository contents, verify a password or prove recovery. Without access to this plan and point you cannot repeat this check. The existing off-device guide remains independent.

## Portable contract

- A user gesture reads one original Settings inventory at a time in memory. The narrow parser requires the exact UTF-8 Settings representation, two-space indentation and final LF, up to 128 KiB. Unknown or duplicate keys, nonportable labels or versions, duplicate IDs and more than 256 entries fail closed. Store may accept additional formats. No code is shared across application boundaries.
- Empty, missing names or versions, and all listed fields present are separate results. Even a valid file cannot establish registry completeness. The same 256 records may come from a longer list. Neither the filename nor an application being installed establishes coverage.
- The v1 JSON report contains counts, unknown/unverified states, the listed UTC backup date, and a SHA-256 pairing value over the UTF-8 JSON array of domain string `usecloudos.recovery.v1`, plan ID, snapshot ID and original inventory text. Keep it private. It contains no raw identifiers, inventory entries, source paths, credentials, file contents or settings. A fingerprint and date can still correlate reports.
- Verification compares the entire bounded report (2 KiB maximum) to the locally recomputed canonical bytes. It never renders imported assertions. No secure-context Web Crypto means no export or verification. The check adds no network operation or persistent browser storage. Unconfirmed or ambiguous selections, denial and changing points discard the review. Normal Backup state polling continues.

## Browser evidence

Synthetic HTTP responses in Chromium 156.0.8078.79 on the production Backup bundle and Shadow DOM. No service, real accounts, NAS data, repository or restore. The HTTPS fixture is intercepted in Playwright. It does not verify a deployed TLS configuration.

- [Before](before/) uses a11ef2d334fa7f8b9eb7ec47bb706eb254efd0e1 with the same selected point. [After](after/) uses d6f1c015f88f8774fc9085fca3ee8beba738c65d. Compare the four kit pairs at 1440×900 and 390×844 in light and dark. Review, match, 403 and doubled root text are separate captures.
- Three review passes covered the opening and local file flow, removing extra nested padding and improving action hierarchy, then error handling and focus recovery. Run the existing restore-friendly.mjs from the repository root with REPORT_SHOTS pointing to a temporary directory after building shared packages and Backup. The test uses synthetic filenames, checks the downloaded report, reopens the app and switches points. It checks axe and the keyboard path.
- [Native zoom](native-200/) used a temporary Chromium profile with Appearance → Page zoom set to 200%. Effective viewports were 320×456 and 250×378 CSS pixels at DPR 2, including the browser minimum window width. Tab from the inventory picker through the report picker to Save. The focused button stayed fully visible and kit scroll width equalled client width (252 and 182 CSS pixels). These are browser captures, not phone tests.
