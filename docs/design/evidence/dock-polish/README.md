# Dock selection and concentric icon plate polish

Exact base 417768294cb563a69b8da85ab7465eaf1998c739. Owner correction:
keep outer frame; remove static active ring only. No changes to outer capsule
border, radius, height, glass opacity, position, app glyphs, item dimensions
or navigation. Active state uses existing indicator + aria-current; transparent
1px item reservation prevents geometry shift. Focus-visible remains distinct;
forced colors active marker uses actual system Highlight, and keyboard focus
outline remains on both inactive and active items.

The icon plate inherits its semantic Dock size/radius from the capsule.
Rinner = min(half short side, max(0, outer radius - actual top inset)).
Top inset derives from the actual centered icon stack; compact stack includes
its existing label line-box, gap and end padding. The outer frame was not
changed to produce a nominal concentric relationship.

| Rendered         | Rparent | Measured top inset | Plate diameter | Rinner |
| ---------------- | ------: | -----------------: | -------------: | -----: |
| Desktop 1536×961 |      48 |              19.20 |          57.59 |   28.8 |
| Compact 390×844  |      20 |               5.91 |          36.80 |   14.1 |
| Compact 200%     |      40 |              11.80 |          73.59 |   28.2 |

Actual Chromium measurements; whole desktop and compact screenshots in
both themes, same populated synthetic Home fixture at before and after.
The outer capsule remains painted at 1px. Item active/inactive border stays
transparent; marker moves between Home and Containers, widths unchanged.
Forced-colors 200% captured after actual media style settled and keyboard
roving focus reached the selected Containers item; system marker and outline
verified independently. The unavailable-item dashed state was not removed.

Built production Core and existing Containers frontend only. Baseline
Home 4/4 PASS; final Home + focused Shell 6/6 PASS. Focused compact 200%
forced-colors strengthening 1/1 PASS after waiting for each Radix keyboard
focus transition. JS 146.8/150 KiB gzip. No broad matrix rerun, real host,
backend operation, version or deployment changes.
