# Files Expressive review

Synthetic Chromium 156.0.8078.79 captures. These files are review evidence only. They do not replace visual baselines.

- Before: list details on 45b0b20417fdc15bc200934d8fa2f56fd6faa518 and grid on 7bf49c8b8f4e8996e60cb158f49c57dfb0adb7c9. Files and shared packages were identical on both bases.
- After and zoom: b4109f94592d76efa325637d607ce3c437727bc4, transferred byte-for-byte to cddf535584407b1b7808f333d9110e0ac1f07941. The grid fixture pins Documents through the UI and opens a selected file with a long name. Browser zoom uses Chromium settings at 200%.
- Shell: cddf535584407b1b7808f333d9110e0ac1f07941 on 6c73bdc6ed002a9404324e685da09f1054611fd3. Compact 390 × 844 and desktop 1440 × 900. The compact 200 captures use enlarged root text.

Run `sha256sum -c SHA256SUMS` in this directory. The Files fixtures are grid.spec.ts, ds3-workspace.spec.ts and folder-usage-zoom.spec.ts. The Core shell fixture is ds3-files-window.spec.ts. All locations, permissions and files are synthetic.
