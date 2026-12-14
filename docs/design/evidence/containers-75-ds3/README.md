# Containers hierarchy after DS3

Current candidate combines the original #75 history with main at
`ec15745be39b615e97d63ac4586f599e36121077`. DS3 supplies the layout and normal
empty states. The remaining production changes qualify stale empty / filtered
inventory and restore right-to-left detail tab arrow navigation.

These PNGs are direct local Chromium captures of the Core application entry
point, with the existing synthetic HTTP fixtures and no Docker operations.
Compact 390×844 and desktop 1440×900 are shown in both themes. The hierarchy
and long-value tests also passed at 768×1024 and 1920×1080. Tests use keyboard
navigation, focus restoration, shell geometry and serious/critical axe checks.
The initial compact run exposed an outdated Dock locator; compact was rerun
after correcting it for DS3's absent mobile Dock. All 16 cases passed across
the initial run and targeted compact rerun. The two discovery/navigation unit
files passed 20 tests including stale empty / filtered states.

The captures are supplementary, not canonical Linux visual baselines or
official Actions artifacts. The strict visual gate must still run on the exact
PR head. No native Debian install/update, Docker lifecycle, or live data was
tested. The pre-DS3 screenshots remain historical evidence.
