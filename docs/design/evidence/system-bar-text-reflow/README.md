# SystemBar text reflow · UC-100

Local Cloud Debian 13 x64 Chromium 156.0.8078.79; actual screenshots from
Home with the existing synthetic API fixtures. Base
`1d95dff1c0c56b7c937daea4f0d0819fba691cff`. The test sets the root font-size
to 200%, enlarging text and rem-based geometry without changing CSS viewport
width. This is not native browser zoom.

Before the fix, the 768×1024 medium viewport had 100 CSS px of SystemBar
horizontal overflow in both themes: the clock and Control Center fell outside
the bar. At 390×844, the two-line clock also exceeded the viewport top by a
fractional pixel. The desktop 1440×900 case already fit.

| Profile          | Before light                    | After light                    | Before dark                    | After dark                    |
| ---------------- | ------------------------------- | ------------------------------ | ------------------------------ | ----------------------------- |
| Compact 390×844  | [PNG](before-compact-light.png) | [PNG](after-compact-light.png) | [PNG](before-compact-dark.png) | [PNG](after-compact-dark.png) |
| Medium 768×1024  | [PNG](before-medium-light.png)  | [PNG](after-medium-light.png)  | [PNG](before-medium-dark.png)  | [PNG](after-medium-dark.png)  |
| Desktop 1440×900 | [PNG](before-desktop-light.png) | [PNG](after-desktop-light.png) | [PNG](before-desktop-dark.png) | [PNG](after-desktop-dark.png) |

The width-relative container rules preserve existing compact priorities:
the Home launcher, current app identity, full clock and Control Center always
fit in these profiles. Optional CPU/RAM and registry indicators disappear
when the available rem-space is too small and return when text size is reset.
The roomier desktop remains unchanged. Review confirmed the narrower clock's
vertical padding and all three width profiles; all six normal-size before/after
full-screen PNGs matched byte-for-byte locally.

| Keyboard focus at 200% text | Light                             | Dark                             |
| --------------------------- | --------------------------------- | -------------------------------- |
| Compact                     | [PNG](keyboard-compact-light.png) | [PNG](keyboard-compact-dark.png) |
| Medium                      | [PNG](keyboard-medium-light.png)  | [PNG](keyboard-medium-dark.png)  |
| Desktop                     | [PNG](keyboard-desktop-light.png) | [PNG](keyboard-desktop-dark.png) |

The new six cases are registered in the existing Control Center functional CI
spec: medium is an explicit 768px viewport in the desktop project, so coverage
does not depend on modifying workflows. The test checks the bar/visible controls
bounds, complete text of Home and clock, optional modules before and after
resize, genuine Tab, Enter to open Control Center and Escape to restore focus.
The desktop resource popover is also opened by keyboard and dismissed with
focus restored. Axe scoped to the SystemBar reports no serious/critical issues.
No actual setting or operation is selected. Ten existing Control Center and
Household enlarged-text regression cases passed locally.

Only the SystemBar layout is changed; no Home launcher-grid changes from #88
or other app surfaces. Full native browser zoom, real assistive technology,
different locale clock formats, touch hardware and live NAS were not tested.
This is not a claim about all shared-shell geometry. No canonical screenshot
baselines or thresholds were changed.

## Combined regression after main synchronization

Main `2d6d9ac0424ed68a76a9d79ff3206ef336e56575` was integrated
in merge `bbb7b2063bd7a5ac31b95f6c80fa7e4fb11c560e`. In the same local
Chromium environment, the combined SystemBar and Home enlarged-text tests
passed 14 cases (13 skips from project-specific test selection). All six
enlarged SystemBar PNGs matched the original after-fix PNGs byte-for-byte.
The recovery test now explicitly resets the root text scale, checks restored
CPU/RAM and registry indicators at medium and desktop widths (still hidden at
compact), retained Control Center focus, and complete Home and clock bounds.

| Profile | Reset light                            | Reset dark                            | Home launcher focus at 200% light              | Home launcher focus at 200% dark              |
| ------- | -------------------------------------- | ------------------------------------- | ---------------------------------------------- | --------------------------------------------- |
| Compact | [PNG](sync/restored-compact-light.png) | [PNG](sync/restored-compact-dark.png) | [PNG](sync/focused-launcher-compact-light.png) | [PNG](sync/focused-launcher-compact-dark.png) |
| Medium  | [PNG](sync/restored-medium-light.png)  | [PNG](sync/restored-medium-dark.png)  | [PNG](sync/focused-launcher-medium-light.png)  | [PNG](sync/focused-launcher-medium-dark.png)  |
| Desktop | [PNG](sync/restored-desktop-light.png) | [PNG](sync/restored-desktop-dark.png) | [PNG](sync/focused-launcher-desktop-light.png) | [PNG](sync/focused-launcher-desktop-dark.png) |

These are separately captured, visually reviewed local synthetic regression
screenshots, not replacement canonical baselines. The accepted Home grid
implementation, test and evidence from #88 remain unchanged.
