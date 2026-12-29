# Containers inventory and detail review

These are original browser captures of the built app in the Core shell at `/apps/containers`. All services and lifecycle responses were synthetic. No Docker daemon or user data was involved.

- **Before** — `7bf49c8b8f4e8996e60cb158f49c57dfb0adb7c9`
- **After** — `3534c7cfb77254e3673d0227949d5c0a80396699`, with identical Containers sources and tests transferred to `ed31fbee136f66a663d728bce1b7df4ac64fc1b5`
- Chromium 156.0.8078.79 on Linux. Paired 390×844 and 1440×900 inventory and detail captures use the same six synthetic workloads. The additional tiny inventory is 320×720. The compact zoom capture uses browser zoom 200% (195 CSS px).
- `final-shots` uses the separate Playwright acceptance scenarios in `acceptance/surfaces.pw.ts` and `acceptance/inventory.ts`. It covers refresh failure, unknown state, unavailable inventory, confirmation, rejected restart and saved readings.

These files retain the original shell from the review checkpoint. The later Settings and Store changes are outside this capture. No canonical snapshots or thresholds are replaced. Verify this subset with `sha256sum -c SHA256SUMS` from this directory. The complete 154-PNG source archive had SHA-256 `cd67808add2accd87a3e97e98bbf279d38a063cef7bbc36676c0469a19436b0b`.
