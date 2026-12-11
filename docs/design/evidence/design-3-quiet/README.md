# Design 3.0 — D · Quiet premium OS / visual-first

A third-round isolated concept, not a production change. Previous B
`bf45ca52e2f286f9e2eafdcca2df110217bc6188` is preserved. Shared Moss seed
`#a7c957`; original CSS landscape, installed Roboto Flex and Material Symbols
Rounded. No copied OS assets or code.

[Contact sheet](contact-sheet.png) · [Desktop Home](home-desktop.png) ·
[Desktop Files](files-desktop.png) · [Compact Home](home-compact.png).

Unlike B's split canvas and status cards, D centres one coherent group of
app launchers against an atmospheric landscape. App icons use the same optical
envelope, glyph scale and corner rhythm, distinguished by restrained tonal
colour. A small inline status summary keeps capacity, latest backup and
unverified recovery visible. The edge system bar and compact dock remain
consistent across both sizes; Files hides the desktop launchers and uses a
near-full inset window, flat rows and location sidebar.

All content is fictional. The five configured apps and a writable Documents
location are illustrative, not actual permissions; the 30 GB free and last
backup at 09:12 are fixtures. No claim of verified recovery.

## Capture

```sh
node docs/design/concepts/ds3-quiet/concept.mjs /tmp/ds3-quiet
node docs/design/concepts/ds3-quiet/capture.mjs /tmp/ds3-quiet
python docs/design/concepts/ds3-quiet/contact-sheet.py
```

Optional `DS3_DEPS`, `DS3_FONTS`, `DS3_CHROMIUM` point at existing local
dependencies, font files and browser. Chromium 156.0.8078.79: all three
requested viewports passed, no document overflow, page errors or HTTP(S)
requests. Axe: no serious/critical violations. Reviewed the actual capture
sheet; this is a static visual proposal with inert controls, not a functional,
native-zoom or end-to-end accessibility audit. No production integration,
backend, real files, accounts, permissions or other operations.
