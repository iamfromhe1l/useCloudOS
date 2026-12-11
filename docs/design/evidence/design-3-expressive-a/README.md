# DS 3.0 — Variant A: Expressive OS

**Selection study only**, superseding neither the frozen DS2 contract nor the
previous [Moss/Lavender study](../design-3-concepts/README.md). Parent revision:
`02872ede78e4c65dbff416047c76e05b40515892`. No production code, defaults, app APIs,
permissions, deployment or real data touched. Niaz selects a direction first.

[Overview — six actual Chromium captures](overview.png)

| Capture | Dimensions | Composition |
| --- | --- | --- |
| [Configured Home](home-configured.png) | 1440 × 900 | Large time/date typography; five distinct app silhouettes directly on original wallpaper; two meaningful asymmetric widgets; compact edge bar and dock. |
| [Control Center](control-center.png) | 1440 × 900 | Bounded upper-right system layer: status, appearance, settings, storage and notifications. |
| [Files desktop](files-desktop.png) | 1440 × 900 | Near-full inset window, persistent locations, efficient document list; no desktop launchers behind. |
| [Clean Home](home-clean.png) | 1440 × 900 | Only Store and Settings installed; illustrated discovery prompt is not a launcher. |
| [Files compact](files-compact.png) | 390 × 844 | Same fixture and icon identity, single panel, list metadata, pinned footer and bottom navigation. |
| [Backup dark](backup-dark.png) | 1440 × 900 | Large completed-copy object; independently visible unverified recovery; flat activity rows. |

## Design choices

One Moss seed (#a7c957, same as checkpoint), not a palette comparison. Original
static layered wallpaper, strongly different app tile silhouettes, asymmetric
radii, large numeric typography, solid tonal system chrome, compact command
surfaces, no technical resources on ordinary Home. Storage is a free-space
quantity, not a fabricated percentage. Backup fixture is completed today 09:12,
14 files, 26.8 MB; recovery has not been verified. Documents contains Family,
Home & bills, House insurance.pdf, Weekend plans.txt and Kitchen photo.jpg.
All values are fictional fixtures. App/window commands are visual placeholders,
not actual operations. Navigation between Home, Files and Backup, opening and
closing Control Center and its theme toggle are concept-only interactions.

References: existing DS2 contract, owner supplementary brief in [Design 3.0
report](https://chatgpt.com/space/page_d5e29967c19881918e97ac28992f3b4c),
Material You and end-4 / illogical-impulse composition principles, UmbrelOS
product category; no third-party source or visual assets copied. No new libraries.

## Reproduce and limitations

From repository root:

```sh
node docs/design/concepts/expressive-a/concept.mjs /tmp/usecloud-expressive-a
python -m http.server 8765 --bind 127.0.0.1 --directory /tmp/usecloud-expressive-a
# in another shell
DS3_PLAYWRIGHT=/opt/codex/cua_node/lib/node_modules/playwright/index.mjs \
  node docs/design/concepts/expressive-a/capture.mjs /tmp/usecloud-expressive-a
python docs/design/concepts/expressive-a/contact-sheet.py
```

`DS3_PLAYWRIGHT`, `DS3_CHROMIUM`, `DS3_BASE_URL` can point to an existing local
installation/server. The replacement Cloud checkout did not contain the project
node_modules, so the concept uses sampled tonal pairs from the previous Moss
captures rather than re-running MCU, installed Open Sans as a fallback rather
than Roboto Flex, and original inline SVG glyphs instead of Symbols assets.
These are concept limitations, not new production technology decisions. If
selected, implement with existing @usecloud/ui, @usecloud/theme, Material Color
Utilities, Roboto Flex, Symbols and Radix behavior. Wallpaper customization,
dynamic seed generation, developer mode and actual application actions are not
implemented here. No full production audits or build claimed.

Chromium 156.0.8078.79, DPR 1, local HTTP generated entry points: six captures,
no document viewport overflow or page errors; Home → Files through launcher →
Home via Close; keyboard Enter opens Control Center, Escape dismisses, focus
returns. Reviewed all captures after one refinement pass: removed misleading
capacity meter and redundant Home status, improved greeting contrast and dock
label spacing. File navigation was blocked by browser administration policy;
used a regular loopback HTTP server for the concept, without changing policy.
Full accessibility, live APIs, custom wallpaper persistence, production theme
pipeline, NAS performance and additional responsive states remain unverified.
