# Transparent Core application title bar

Base a386ad5f1009401df88a5e2782e81771060576ff. Header background removed:
computed alpha 0, no background image, divider 0px, shadow none, backdrop
filter none. Retained the former separator's 1px of layout space as block-end
padding. Outer window border remains 1px. Icon/title/actions and Dock
unchanged, single pointer-inert window underlay is still the only blur plane
(28px normally, none in forced-colors and explicit reduced transparency).

Actual Chromium title geometry: 24px desktop, 20px compact, 40px at 200%;
icon inset 8px normal /16px enlarged; adjacent radii remain unchanged, all
title range inside its allocation, no title/control overlap; 44px targets.

| Theme / actual painted backing | Title contrast |
| ------------------------------ | -------------: |
| Dark default                   |        15.58:1 |
| Dark extreme white wallpaper   |         8.28:1 |
| Light default                  |        15.20:1 |
| Light extreme black wallpaper  |        12.21:1 |

Existing Settings contrast fixture samples the actual rendered backing pixel
behind the text range; all pairs exceed 4.5:1. Both desktop 1536×961 and
compact 390×844 (including 200%, forced colors and reduced transparency)
passed focused tests. 3/3 PASS, 1 conditional skip. Production Core initial
JS 146.8/150 KiB gzip, CSS 16.6/40. No new backend operations. AppLayout
and body/sidebar consumers are purposely unchanged in this isolated branch.
