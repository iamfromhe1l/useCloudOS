# Settings · Storage · Drive health

Local Chromium 156.0.8078.79 against a production Vite preview. All HTTP responses are synthetic. No drive, SMART command or real account was used. These screenshots are review evidence, not canonical baselines.

- Before — unmodified frontend at `49eb9cd0be332ad864d1990f770d0b742f9dd3a9`. The frontend tree is identical to that of the combined backend parent `bb1280a048b3a70fe068bb7d059ec18b3f92a7b7`. Use `preparePage`, the devices from `tests/storage-inventory.ts`, then Settings → Storage → View devices. Center Device activity.
- After — the frontend alongside these captures. Run `tests/storage-overview.spec.ts` with the compact and desktop projects, full Chromium, `-g 'Drive health'`, and `USECLOUD_STORAGE_EVIDENCE` set to the capture directory. Both themes use 390 × 844 and 1440 × 900.
- Entry shows the chosen disk before any health request. History shows an independent past warning alongside a passing current check. The health response deliberately reports a different model for the same kernel name. The complete new inventory replaces the old one. Only the open panel retains the health result.
- Failed shows an explicit 0 °C and unknown history. Partial shows a confirmed failure with incomplete diagnostics, without temperature or history. Standby reports no verdict. Unavailable illustrates the production collector limitation.
- Root200 changes only the root font size. Zoom200 changes Chromium's default page zoom and asserts 195 and 720 CSS pixels. Forced200 adds forced colors with reduced motion.
- The protected backend integration is a separate gate. Server timestamps and measurements here are fixture values.
