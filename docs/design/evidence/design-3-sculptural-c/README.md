# UC-115 · Material Desktop / Sculptural C

**Concept only.** Third visual selection round, parent checkpoint
`194f4c9e0ea58342e2e9450bca37821e346efff1`. Previous [color study](../design-3-concepts/README.md)
and [Expressive A](../design-3-expressive-a/README.md) remain untouched.
No production UI, app defaults, data, permissions or backend modifications.

[Overview, including actual icon detail crops](overview.png)

- [Configured Home, 1440×900](home-desktop.png): original folded-ribbon wallpaper,
  centrally aligned launchers, small time display, one compact status strip;
  dark edge system bar and icon-first dock.
- [Files, 1440×900](files-desktop.png): nearly full inset window, no desktop icons
  behind; restrained window title, locations rail, single action group, flat
  file rows.
- [Configured Home, 390×844](home-compact.png): same objects on a two-row grid,
  bottom dock labels, brief status strip; no oversized hero or dense dashboard.

Owner feedback: icons and shapes are the principal comparison. The new original
24×24 outline glyph family uses rounded joins and a common optical scale;
folder, stacked check, box, shopping bag and gear remain recognizable. Soft
rounded tonal vessels use modest depth rather than arbitrary silhouettes.
The wallpaper is locally authored static SVG, not a copied asset, with tonal
ribbon gradients. No animation loop. No big colored widgets. The configuration
is fictional: optional apps Files, Backup, Containers; platform Store/Settings;
30 GB free, server responding, backup today 09:12 (recovery not verified).
All document data is fictional. No actual file or app operations are wired.

## Reproduction

From the repository root:

```sh
node docs/design/concepts/sculptural-c/concept.mjs /tmp/usecloud-sculptural-c
python -m http.server 8766 --bind 127.0.0.1 --directory /tmp/usecloud-sculptural-c
# In a separate shell, use preinstalled Cloud Playwright:
DS3_PLAYWRIGHT=/opt/codex/cua_node/lib/node_modules/playwright/index.mjs \
  node docs/design/concepts/sculptural-c/capture.mjs
python docs/design/concepts/sculptural-c/contact-sheet.py
```

Chromium 156.0.8078.79, DPR 1; three actual captures reviewed. Home launcher's Files
transition and Close returning to Home were tested, with no root overflow or
page errors. Corrected dock selector collision after capture; recaptured all
three. Library contact sheet shows enlarged/cropped details from Home, not new
renders. Local Open Sans, Moss-adapted tonal role values, original SVG glyphs;
no installation of extra dependencies or claim that MCU/Roboto Flex/Material
Symbols actually ran. No production build, real app runtime, native wallpaper
customization, dark-mode matrix or comprehensive accessibility audit. Work
remains selection-only; no production promotion or PR.
