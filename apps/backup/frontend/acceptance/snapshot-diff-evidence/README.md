# Compare two folder snapshots

Base `19f8c815ae6a26f2a03abdb951ea2144ba904542`. Before and entry frames are preserved from the initial UI checkpoint `909979056fc80332d421070b4018188425135ea4`. The direction correction is based on `134cb0f474a2370bc7f20c6719e3285b86e098ce`. SHA-256 of its four-file Git binary diff excluding this evidence directory is `6acc6f8d132371ebd39bce83037575214411ff0e034b6be3f3e38e952883ea35`.

Chromium 156.0.8078.79 loaded production Core and Backup builds with synthetic HTTP routes. The before fixture served the unmodified base Backup bundle and used the same two restore points. No real archives, gateway, disk or backup service participated.

- Before and entry show Backup → Restore → Backup date (autumn). The production Backup index.js SHA-256 values are `14cf384269817be205bc402c63c4eb72fb3240cc2f1fbf0aede19bd7f368d2a2` before and `b8fae2534a35ff4c327051d63e65f3d532a75ddd6a8104cadd962a3a71088591` for entry. The 18 updated or new captures use production Backup index.js `f1fe3009a324a462ceb89e61617153c8f4918aac6da8da8e10801710c1cb3b7a`.
- Report and rows show Compare snapshots → From snapshot (spring) → Compare. Empty is an added folder. Plan.txt changed without changing size. Inbox changed from a file to a folder.
- Reverse and narrow captures compare from autumn to spring. Empty is removed, Old.pdf is added and Inbox changes from a folder to a file. The Backup date sets the To snapshot. Direction frames show both full dates, names and revision disclosures.
- Desktop is 1440 × 900 and compact is 390 × 844. Root uses a 320 × 844 viewport with document text at 200%. Zoom uses Chromium page zoom at 200% on the same 320 px profile (160 CSS px). Both themes use reduced motion.

The browser scenarios are in `acceptance/nested-diff.pw.ts`. Run `sha256sum -c SHA256SUMS` in this directory to verify these review captures. They are independent of visual baselines.
