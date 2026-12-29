# Files Expressive review

Synthetic Chromium 156.0.8078.79 captures. These files are review evidence only. They do not replace visual baselines.

- Before: list details on 45b0b20417fdc15bc200934d8fa2f56fd6faa518 and grid on 7bf49c8b8f4e8996e60cb158f49c57dfb0adb7c9. Files and shared packages were identical on both bases.
- After and zoom: b4109f94592d76efa325637d607ce3c437727bc4, transferred byte-for-byte to cddf535584407b1b7808f333d9110e0ac1f07941. The grid fixture pins Documents through the UI and opens a selected file with a long name. Browser zoom uses Chromium settings at 200%.
- Shell: cddf535584407b1b7808f333d9110e0ac1f07941 on 6c73bdc6ed002a9404324e685da09f1054611fd3. Compact 390 × 844 and desktop 1440 × 900. The compact 200 captures use enlarged root text.

Run `sha256sum -c SHA256SUMS` in this directory. The Files fixtures are grid.spec.ts, ds3-workspace.spec.ts and folder-usage-zoom.spec.ts. The Core shell fixture is ds3-files-window.spec.ts. All locations, permissions and files are synthetic.

## Command grouping and area navigation

The original comparisons above predate the toolbar correction. For the corrected layout use `commands/after` and `commands/family`. The paired `commands/before` captures use 12835d309f292d4a8eb457f0e0e129cd03485ab1. The corrected captures use 11400f5e21c34fdd3cb54a34945a63f61a04e348 on e2ed108a0276e7f00521bf99d632bd41d16a1cfd.

- Normal: writable synthetic Shared folder with Family navigation. Desktop opens the file inspector.
- Spacing: the grid fixture's commands with 0.09em letter spacing. The 390 profile resizes to 377 CSS pixels and the 1440 profile keeps the inspector open. On the old layout View dropped from 236 to 284 and from 124 to 174 respectively. This independently reproduces the geometry, without establishing why the hosted renderer differed.
- Browser200: native Chromium 200% zoom. Root200: doubled root font size. Compact captures tab through the four secondary actions to View. Below 188 CSS pixels of available toolbar space the group uses two columns to preserve 44px targets.
- Family: keyboard focus in the synthetic Core household journey after switching areas. The existing Core test verifies the active Shared storage button and focus again after returning.

The revised grid test checks hit areas, tab order, adjacent commands, overflow and wider text metrics. No baseline or tolerance was changed.
