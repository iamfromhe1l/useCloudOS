# Design 3.0 — «Облако дома», direction study

This is an isolated, offline visual hypothesis for Niaz, not a production DS
migration or a new app. Base: `6fc74ab4b6bb32cf8924cc2b9404c7a6e3a663fd`
(main and the exact revision reviewed in D's 11 December audit). No changes to
the frozen DS2 defaults, platform runtime, features, auth or other branches.

## Choose a visual direction

[Before/after contact sheet](overview.png) combines existing untouched PNGs and
the four contemporary Chromium concept captures. Select a Home seed, not a new
framework: **Moss** is the warm expressive baseline, **Lavender** is the exact
same composition with a different seed and corresponding wallpaper. The object
silhouette, typography, hierarchy, dock, command icons and status language stay
recognizable across the two themes and the apps. The large empty area of the
desktop is deliberate: it is workspace, not a missing widget.

| Capture | Viewport / variant | Intent |
| --- | --- | --- |
| [Home Moss](home-moss.png) | 1440×900, light, Moss | Visible wallpaper, two system app launchers, a first meaningful action |
| [Home Lavender](home-lavender.png) | 1440×900, light, Lavender | Same composition; alternate soft palette |
| [Files](files-compact.png) | 390×844, light, Moss | One folder and a flat document list; concise file type, name and metadata |
| [Backup](backup-dark.png) | 1440×900, dark, Moss | Last confirmed copy is primary; unverified recovery remains visible and separate |
| [Store preview](home-store-preview.png) | 1440×900, light, Moss | Keyboard activation and modal focus; nothing installed |
| [File actions](files-actions-preview.png) | 390×844, light, Moss | Selected document identity and an action preview; no file mutation |
| [Recovery preview](backup-recovery-preview.png) | 1440×900, dark, Moss | Unverified recovery warning; no actual recovery |

### Before reference sources

- [Clean Home](../../../../core/frontend/tests/__screenshots__/desktop/home-clean-light.png), original 1440×900.
- [Files](../household-complete-walkthrough/compact-light/03a-files-list.png), original 390×844.
- [Backup](../household-complete-walkthrough/desktop-dark/04-backup.png), original 1440×900.

Files reference shows read-only Shared storage; the concept deliberately depicts
a fictional **writable** Documents folder with five fictional items, to evaluate
ordinary actions and realistic list density. It is not a like-for-like permission
or visual-regression comparison. The production read-only warning and behaviour
must remain when that state applies. Backup copy date/item counts and storage
amounts are synthetic, not measurements or operational guarantees. Home current
unknown capacity stays unknown. No actual optional apps are installed.

## Reproduce

From repository root, with the already installed project dependencies:

```sh
node docs/design/concepts/ds3/concept.mjs /tmp/usecloud-ds3
node docs/design/concepts/ds3/capture.mjs /tmp/usecloud-ds3 docs/design/evidence/design-3-concepts
python docs/design/concepts/ds3/contact-sheet.py
```

Use `DS3_DEPS` for the existing workspace node_modules directory if separate,
`DS3_FONTS` for the existing Roboto Flex package files location, and
`DS3_CHROMIUM` for the installed Chromium executable. The generator bundles the
already installed Material Color Utilities with the existing esbuild, derives
Tonal Spot roles using two seeds, embeds the installed Material Symbols Rounded SVG
assets and Roboto Flex font, and creates four self-contained HTML documents in the
specified scratch folder. It does not use production frontend imports, network,
CDN, real data, app APIs, or newly installed dependencies. Local concept styles
experiment with wallpaper and icon identity independently of the shared defaults.
The normal Playwright content-rendering API captures those generated documents,
not a live application. Pillow assembles the contact sheet without changing
any original captures.

Verified headless Chromium 156.0.8078.79, DPR 1, explicit viewports above,
font readiness, no runtime errors/root overflow, Enter open, Escape close and
focus return for three preview overlays. Reviewed all four layouts and all three
overlays. No production build, strict baseline changes, user study, app
installation, real backup, WCAG certification, broader breakpoint matrix or
performance claims. Overlay content is non-operational; the purpose is image
review and selecting a design direction before production changes.

References: D's design audit (11 December), [Material 3 expressive](https://m3.material.io/blog/building-with-m3-expressive),
[Material 3 color roles](https://m3.material.io/styles/color/roles), existing
[DS2 foundations](../../foundations.md), [color](../../color.md), [shape](../../shape.md),
[typography](../../typography.md), [shell](../../shell.md) and [Files](../../files.md).
The official Material pages returned client-rendered shells in the reading tool;
the detailed interpretation is based on D's audited report and existing tokens.
