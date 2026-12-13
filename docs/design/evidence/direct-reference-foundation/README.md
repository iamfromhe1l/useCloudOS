# Direct reference foundation, synthetic Chromium captures

Baseline `c757c6d0ae16f0c7b78a58a479c3502b0d13308f`. These are real production
frontend captures, not reference images. User JPEGs were not copied to Git.
The private shared path did not exist in this environment; the authorized
Library materialization returned HTTP 403. Independent side-by-side against
the originals is NOT RUN. Comparison below is against the coordinates and
visual description supplied in the task.

## Visual comparison at 1536×961 (approximate painted bounds)

| Element                  | Supplied bounds                | Actual capture                 |
| ------------------------ | ------------------------------ | ------------------------------ |
| Apps rail                | x55–270, y120–535              | x51–251, y95–490               |
| Main region              | x315–1480, y94–770             | x312–1485, y90–742             |
| Upper right status       | x935–1460, y95–270             | x921–1485, y90–258             |
| Storage / supporting row | x320–896 / x923–1480, y287–486 | x312–905 / x921–1485, y274–502 |
| Lower pair               | x315–910 / x938–1480, y500–767 | x312–891 / x907–1485, y518–742 |
| Populated Dock           | x429–1106, y835–934            | x437–1099, y838–934            |
| Containers window        | x31–1508, y69–806              | x28–1508, y70–826              |

The image composition is substantially closer to supplied proportions than
the old oversized olive hero and miniature Dock. Dark glass softly reveals
wallpaper through its perimeter; glass depth is clearest at window corners.
The decorative shapes are original CSS/SVG, not copied reference imagery.
The fitted lower row is slightly shorter than supplied, and the Home Dock
uses only installed applications. No visual acceptance is claimed: the exact
JPEG colors, shapes, icon style, typography and relative spacing cannot be
independently compared; application interiors belong to B2.

## Targeted verification

- Real Home production route, populated synthetic fixtures: desktop 1440×900
  and compact 390×844 in both themes; 4/4 PASS. The compact test includes
  keyboard focus, 200% text, forced colors, axe serious/critical and meter
  clearance through 100% capacity. Shared geometry: 2/2 Home-to-Containers
  shell checks, including 200% title reflow and reserved Dock selection.
- Same actual entry at 1536×961: 3/3 PASS (both Home themes, dark Shell).
- Earlier targeted maximize/restore and compact geometry: 2/2 PASS on this
  branch prior to the final desktop Dock height adjustment (compact unchanged).
- Home unit 7/7 PASS; lint changed TS/TSX PASS.
- Theme opacity: 1/1 real Chromium targeted test. Normal fill/pane alpha
  dark 219/184, light 230/209 (out of 255), blur 28px. Both dark and light
  OS reduced transparency, forced colors, explicit preference: both alpha
  255/255 and blur none.
- Production initial JS gzip 146.1/150 KiB; CSS 16.1/40; fonts 73/150.
- Used existing Playwright config with preinstalled `/usr/bin/chromium`,
  localhost Vite preview of built Core, one worker, synthetic existing fixtures
  and a loopback sentinel API proxy. No real host or app operation.
- Full combined matrix and signed install/upgrade NOT RUN. Final integration
  and B2 app interiors require separate verification.
