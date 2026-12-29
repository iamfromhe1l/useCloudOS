# System and data disk paths

Base `27ff3bc2ba6a86cfbafeea343a821e9c7107238e`. The after images use the production Core frontend in this checkpoint. All readings are synthetic. These are diagnostic screenshots, separate from canonical snapshots.

Open Settings → Storage → View devices. Tab from Refresh devices to Disk paths. Enter or Space shows a shortest example from each mount to the first common disk, or to a reported endpoint when no common disk is known. The lists include every observed terminal disk. No request is made by expanding the panel.

- Shared and expanded show the direct placement and a path through dm-0, md0 and sda2 to sda. Data also reaches sdb.
- Distinct shows no common observed leaf. Device names alone cannot establish hardware independence, redundancy or backup coverage.
- Unknown ends at a virtual device. Mixed retains the confirmed common disk and identifies the unresolved branch.
- Root doubles the document font size. Zoom uses Chromium Appearance at 200%. The compact project uses a 320 px viewport for these checks (160 CSS px at browser zoom), the desktop project uses 390 px (195 CSS px). Ordinary captures are 390 × 844 and 1440 × 900 in light and dark themes.

Reproduce using `tests/storage-overview.spec.ts`, matching `Storage backing` with the desktop and compact projects, full Chromium and `USECLOUD_STORAGE_EVIDENCE` set to a separate output directory. The before images use the same synthetic reading and centered placement region on the base build. Verify the images here with `sha256sum -c SHA256SUMS`.
