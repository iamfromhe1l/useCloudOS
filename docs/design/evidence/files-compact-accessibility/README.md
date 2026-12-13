# Files compact accessibility — UC-095

Source baseline: `feat/files-compact-accessibility`, Draft PR #96. This package
keeps ordinary Files browsing and the first-document flow usable on a phone at
an enlarged root font size. The existing UI, rights and upload behavior are
unchanged; there are no new APIs, operations, access controls or real data.

## What the captures show

The Files custom element is mounted in its browser fixture at a 200% root font
size. The zoom is simulated by setting `document.documentElement.style.fontSize`
to `200%`, so rem-based Tailwind scales while the viewport stays fixed. This is
distinct from native browser zoom, which scales the viewport itself; the two are
not interchangeable and only the root-font simulation is captured here.

Compact is the real 390 × 844 regression viewport; desktop is the real
1440 × 900 frame. At 200% the compact toolbar dominates the 844px height, so the
list and the empty state sit below the fold. The compact list is captured at the
initial scroll, with the list scrolled into view, and in a 1600px-tall review
frame. The compact empty state is captured at the true 390 × 844 frame after the
explanation is reached by keyboard alone — Tab into the named scroll region, then
End — plus the same tall review frame. Desktop uses the real 1440 × 900 frame in
both themes.

## Name truncation and discoverability

The listing follows the frozen contract: long names truncate in the row and keep
the full text in `title` and the row `aria-label`. Truncation is intentional and
is not changed to wrapping. The full name stays readably discoverable in three
places: the row `title` tooltip, the row `aria-label` for assistive technology,
and the object menu, whose label always carries the complete name. The Details
dialog renders name and relative path as technical properties that wrap, per the
typography contract. The browser regression asserts the truncated row still
exposes the full name through `title`/`aria-label`, and that the object menu for
a clipped fixture name contains the complete name.

The compact name column was widened (smaller row padding, gap and content inset)
so short fixture names render in full even under the wider font metrics of the
CI runner. The CI `ubuntu-24.04` Chromium resolves `system-ui` to the runner's
default sans, which is wider than the Windows Segoe used locally; the widened
column keeps short names unclipped under both. Only the 12-character fixture
name may truncate, and its full name remains discoverable as above.

## Keyboard reachability

At 390 × 844 with 200% root text, Tab focuses Folder contents. Successive
ArrowDown presses reveal the [heading](empty-200-compact-light-through-line-1.png)
and explanation lines [1](empty-200-compact-light-through-line-2.png),
[2](empty-200-compact-light-through-line-3.png),
[3](empty-200-compact-light-through-line-4.png) and
[4](empty-200-compact-light-through-line-5.png). The test checks each rendered
text fragment in order against both the viewport and the focused scrollport.
These light-theme frames supplement the separate End check below.


Tab from the document start reaches the first row's Actions button without
programmatic focus; Enter opens the Radix menu and Escape closes it. The
empty-folder explanation is likewise keyboard-reachable: Tab focuses the named
scroll region and End scrolls the explanation into the visible window — the
region clips its content, so the explanation is read across scroll positions
rather than in a single frame. After the menu closes with Escape, focus returns
to the menu trigger. The menu trigger and items meet the 44px touch target
doubled by 200% zoom (at least 88px). No horizontal overflow is asserted on the document, the list or the
content scroll region, and the breadcrumb rail never paints over the search
field.

| State                                | Compact light                             | Compact dark                             | Desktop light                      | Desktop dark                      |
| ------------------------------------ | ----------------------------------------- | ---------------------------------------- | ---------------------------------- | --------------------------------- |
| List, initial scroll (390 × 844)     | [PNG](list-200-compact-light-initial.png) | [PNG](list-200-compact-dark-initial.png) | —                                  | —                                 |
| List, scrolled into view (390 × 844) | [PNG](list-200-compact-light-list.png)    | [PNG](list-200-compact-dark-list.png)    | —                                  | —                                 |
| List, review frame                   | [PNG](list-200-compact-light.png)         | [PNG](list-200-compact-dark.png)         | [PNG](list-200-desktop-light.png)  | [PNG](list-200-desktop-dark.png)  |
| Empty folder                         | [PNG](empty-200-compact-light.png)        | [PNG](empty-200-compact-dark.png)        | [PNG](empty-200-desktop-light.png) | [PNG](empty-200-desktop-dark.png) |
| Empty folder, review frame           | [PNG](empty-200-compact-light-tall.png)   | [PNG](empty-200-compact-dark-tall.png)   | —                                  | —                                 |

Compact initial/list/empty frames are the real 390 × 844 viewport; the compact
review frames are 390 × 1600. Desktop frames are 1440 × 900.

## Reproduction

With existing project dependencies and Chromium:

```sh
npm run build:shared
npm run test -w @usecloud/files
npm run build -w @usecloud/files
USECLOUD_FILES_EVIDENCE=1 npm run test:e2e -w @usecloud/files -- compact-accessibility.spec.ts
```

The spec runs in the standard two CI profiles (compact-light, desktop-dark) and
asserts overflow, name readability, touch targets and keyboard traversal without
capturing images. Evidence capture is opt-in via `USECLOUD_FILES_EVIDENCE=1` and
writes the PNGs above to this directory.

These are evidence, not visual baselines. The read-only fixture uses synthetic
entries and intercepted API requests only; no real files, storage, backend,
credentials or access rights were exercised, and this does not validate
production behavior.
