# Design 3.0 — B · Premium Tonal OS

Isolated visual concept from foundation `02872ede78e4c65dbff416047c76e05b40515892`.
Not a production migration, not a PR. Compare with variant A on the same
Moss seed (`#a7c957`) and ordinary fictional household fixtures.

[Six-screen contact sheet](contact-sheet.png)

| Capture | Viewport | Design intent |
| --- | --- | --- |
| [Configured Home](home-configured.png) | 1440×900 light | Five individual desktop launchers, two tonal status widgets, open wallpaper |
| [Control Center](home-control.png) | 1440×900 light | Edge-anchored utility, confirmed status, recovery warning, collapsed technical details |
| [Files](files-desktop.png) | 1440×900 light | Inset window, persistent location sidebar, clean document table |
| [Clean Home](home-clean.png) | 1440×900 light | Store and Settings only; optional apps are not installed |
| [Compact Files](files-compact.png) | 390×844 light | Same document hierarchy and commands, compact list metadata and dock |
| [Backup](backup-dark.png) | 1440×900 dark | One focal confirmed copy, separate unverified recovery and flat activity |

The proposal is an original, calm tonal alternative to the more expressive
direction: a narrow full-edge status strip rather than a web header,
individually coloured app symbols on matte Moss wallpaper, asymmetric
information widgets, solid surfaces with restrained elevation, and a single
centered dock. Open applications use the same window chrome and leave a narrow
wallpaper rim; desktop launchers are not rendered behind windows.
Visual inspiration: the broader personal OS idiom and
[end-4/dots-hyprland](https://github.com/end-4/dots-hyprland), not copied code or assets.

Everything is synthetic, including the 30 GB available, response status,
today's 09:12 copy (14 files, 26.8 MB), and fictional Documents contents.
A writable location is illustrated; no actual permission or operation is
implied. Recovery has not been verified. The clean state does not imply
Backup is installed. Developer details are collapsed by default.

## Reproduction and checks

Use already available project dependencies and the same local Chromium:

```sh
node docs/design/concepts/ds3-premium/concept.mjs /tmp/ds3-premium
node docs/design/concepts/ds3-premium/capture.mjs /tmp/ds3-premium
python docs/design/concepts/ds3-premium/contact-sheet.py
```

`DS3_DEPS`, `DS3_FONTS`, and `DS3_CHROMIUM` can point to existing
dependency, Roboto Flex font, and Chromium paths. Chromium 156.0.8078.79:
six actual capture viewports, no overflow, uncaught browser errors or
HTTP(S) requests. Axe checked all six: no serious/critical violations.
Control Center opens via Enter, Escape closes it and returns focus; checked
on the actual offline HTML. Other buttons only depict layout and do not
perform operations. This is not a complete interaction or native browser
zoom audit. No real API, data, installation, host operations, or production
permissions were exercised. The preceding concept and evidence are unchanged.
