# Home setup · browser evidence

Chromium 156.0.8078.79, real Core route `/`, synthetic session, registry and filesystems. Source fixture in [home-setup.spec.ts](../../../../core/frontend/tests/home-setup.spec.ts). No physical devices, app writes or actual backup checks.

- **before** · 94e9e376cbf74059585d2397bb22633d32877f00 with capture harness only.
- **after** · a8921a198be983cc1f18d2ca1d1cab6bd1b34753 (final import formatting normalized after capture). Same 1440×900 desktop and 390×844 compact, both themes. Clean registry vs running Files and stopped Backup. Dark stale shows the failed registry refresh and withheld app actions.
- **zoom** · isolated Chromium profile set to 200% page zoom via browser settings. Find Files focused. Desktop 1440×900 and compact 640×1000 yielded 720×450 and 320×500 CSS pixels with no page overflow. This does not verify a 195 CSS pixel viewport.

Three browser review rounds covered initial layout, tighter compact spacing and final state/focus review. Keyboard navigation, held refresh, 503, retry and member visibility are covered in the spec. Captures check shell geometry and serious/critical axe findings. These PNGs are review evidence only. No canonical snapshots or thresholds changed.

Storage opens the existing diagnostic tab. The Store has no package-specific route. Setup opens the catalog for explicit selection and uses Settings → Apps for installed, unavailable software. No automatic setup, tracked checklist, or assertion of a verified copy. Independent architecture and design review pending.
