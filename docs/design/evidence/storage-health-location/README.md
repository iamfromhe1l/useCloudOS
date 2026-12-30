# Select a drive by storage location

Open Settings → Storage → View devices → Disk paths. Choose a disk to focus the existing Disk selector. Only Check health requests a reading. Selecting a different disk cancels a pending check and clears its result. The selector still includes disks outside the observed paths.

These are diagnostic Chromium captures with synthetic HTTP fixtures and production Core assets. The before images use d0322f0e6f778d4f0e5ed73ca3b14a350671e224. They show the expanded paths panel with the same initial inventory as the choices images. No canonical snapshots are replaced.

- Choices shows one button for sda, reached by both mounts, and another for sdb, reached only by Data.
- Replaced shows a new model at sda. The returned inventory places it under System only. The earlier Data path is gone. A previous warning remains visible alongside the current verdict.
- Standby shows the path to sdb and no health verdict. Example paths are observations from this response, not persistent hardware identities.
- Picker and narrow result images include an unresolved virtual branch. The observed Data path remains usable. An incomplete path set cannot establish that other disks are absent.

Ordinary compact, medium and desktop images use 390 × 844, 768 × 1024 and 1440 × 900. Narrow tests override the compact and desktop widths to 320 and 390 respectively. Root doubles the document font size. Zoom sets Chromium Appearance to 200% (160 and 195 CSS pixels). Active enables forced colors. Both themes use reduced motion.

Build Core, set USECLOUD_STORAGE_EVIDENCE to a scratch directory and run storage-overview.spec.ts with the Storage location filter for compact, medium and desktop in full Chromium. The narrow medium run repeats 390 and is omitted from the images. Use Storage backing paths on the base for the before captures. Check the images here with `sha256sum -c SHA256SUMS`.
