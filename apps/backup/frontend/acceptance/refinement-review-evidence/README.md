# Backup #106 review delta

Actual Chromium 156.0.8078.79 on Core /apps/backup, source a95128f23bfd60ffd7321c165cfff72fc31be085.
Synthetic Family documents plan; accepted DS3 foundation with existing Core shell,
Moss seed. The earlier refinement evidence remains unchanged.

- desktop and compact light/dark at normal text: actual older backup history is
  fully visible within the first desktop app viewport; selected nav uses the
  canonical selection pair with an accent edge.
- dark 200% root text at desktop and compact: app-local horizontal reflow, actual
  keyboard Tab/Enter navigation, primary action reachable by scrolling.
- forced 200%: selected double border distinct from external solid focus outline.
  Both unfocused and focused selected states asserted by Chromium.

Tests: Backup build PASS; scoped ESLint zero warnings; 4/4 targeted browser
cases PASS, including axe critical/serious filter; after adding an independent
unfocused selected assertion, 2/2 dark cases rerun PASS. Existing unit baseline
unchanged (not rerun for CSS/nav class/test delta). No new actual operation,
permission, version or backend change; stale and history assertions preserved.
Final shell and second seed on integrated head still need checking after shell
acceptance. No claim of production installation or final owner visual approval.
