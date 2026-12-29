# Compare two folder snapshots

Base `19f8c815ae6a26f2a03abdb951ea2144ba904542`. The SHA-256 of the seven-file Git binary diff (excluding this evidence directory) is `a8e3c9d4dfb52edd1dd8341236ede7d9b80fe7301b89d19d6e57dc590b3d311d`.

Chromium 156.0.8078.79 loaded production Core and Backup builds with synthetic HTTP routes. The before fixture served the unmodified base Backup bundle and used the same two restore points. No real archives, gateway, disk or backup service participated.

- Before and entry show Backup → Restore → Backup date (autumn). The production Backup index.js SHA-256 values are `14cf384269817be205bc402c63c4eb72fb3240cc2f1fbf0aede19bd7f368d2a2` before and `b8fae2534a35ff4c327051d63e65f3d532a75ddd6a8104cadd962a3a71088591` after.
- Report and rows show Compare snapshots → Before snapshot (spring) → Compare. Empty is an added folder. Plan.txt changed without changing size. Inbox changed from a file to a folder.
- Desktop is 1440 × 900 and compact is 390 × 844. Root uses a 320 × 844 viewport with document text at 200%. Zoom uses Chromium page zoom at 200% on the same 320 px profile (160 CSS px). Both themes use reduced motion.

The browser scenarios are in `acceptance/nested-diff.pw.ts`. Run `sha256sum -c SHA256SUMS` in this directory to verify these review captures. They are independent of visual baselines.
