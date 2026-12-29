# Settings → Device info → Backup power

Synthetic Chromium 156.0.8078.79, local Vite production builds. Before captures use
`10274df3ad1b5bc9f4be6d6e31f8796ae8dac849`. After captures use `ce1c1c63770b7a1bb490f143bd9e2fb97c1ef58e` plus the eight
frontend files in this change (Git binary patch SHA-256
`2c26bacee28531bda2bc2974565a7af11bdc9b0d97fa46eb84150125d5e90834`, excluding this directory).
These are review captures, not canonical regression baselines.

- Desktop 1440×900 and compact 390×844 in light and dark. The settings-friendly-ux
  Backup power tests use intercepted session and UPS responses. Idle, battery,
  mains with warnings and zero readings, then input unknown with warnings only.
  Result views are scrolled to the panel.
- Separate 320×844 captures with reduced motion. Root sets the document font
  size to 200%. Zoom uses Chromium Appearance page zoom 200% (160 CSS px).
  Mains shows discharge and low/replacement flags. Warnings and forced colors
  show an unconfirmed input with low, replacement and forced shutdown signals.
  Each capture centers Low battery after keyboard activation.

The warning-only variant and 31-day estimate limit follow the coordinated
parser contract. No live UPS source, command, power action or hardware test.
