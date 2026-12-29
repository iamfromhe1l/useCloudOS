# Home Expressive · Chromium review

Synthetic Home at 1440×900 and 390×844, light and dark. Original PNG files, no snapshot updates. Check with `sha256sum -c SHA256SUMS` in this directory.

| Before | After |
| --- | --- |
| ![Dark desktop](before-dark-1440.png) | ![Dark desktop, review access](restricted-dark-1440.png) |
| ![Light desktop](before-light-1440.png) | ![Light desktop, review access](restricted-light-1440.png) |
| ![Dark compact](before-dark-390.png) | ![Dark compact, review access](restricted-dark-390.png) |
| ![Light compact](before-light-390.png) | ![Light compact, review access](restricted-light-390.png) |

The four pairs use the same synthetic registry with five desktop apps and empty grants. Before comes from aafba6998c4a527b1f94fe5bac49a870c98c75fe. Only seven Settings reference PNGs changed between this base and 0df7036f3dacca6f2449f4fa43457d6124be6ea9.

After comes from the local d7b3b16d24d90a19bb7c3211cf1e36b662cf1fb4 revision, transferred to ad70fca7682322be834350f4608738c1e778e0a2 with identical Home diff. Supplemental normal (grants present), initial, unavailable, long name (scrolled) and zoom (Chromium 200%, 195 CSS px, scrolled to meter) captures were taken during that revision before the forced-colors-only rule. None emulate forced colors. Forced colors were checked separately with visual-polish-home.

At compact widths check the next action before scrolling, then tab to the application grid and technical details. Review initial, restricted and granted states independently. No storage or backup claim follows from the fixture.
