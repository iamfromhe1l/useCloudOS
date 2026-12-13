# Backup Overview and Restore at 200% text zoom

UC-096: actual Chromium captures of the Backup Overview and Restore tabs with
synthetic HTTP GET fixtures only, at 200% text zoom on desktop 1440 × 900 and
compact 390 × 844, light and dark. No real backup, restore, download, file
operation or password access was performed.

Enlarged text is emulated by doubling the root font size, the same methodology
as the household accessibility audit; **this is not full browser zoom**, which
would also halve the CSS viewport width. The rem-based breakpoints stay fixed,
so the compact layout keeps its 390px width while text scales. Locale: en-US;
time zone: UTC. Sources are paths relative to shared storage (`photos`). The
Overview fixture has a confirmed backup and a passed trial; the Restore fixture
selects the confirmed snapshot with its passed trial.

| Section  | Desktop light                              | Desktop dark                              | Compact light                              | Compact dark                              |
| -------- | ------------------------------------------ | ----------------------------------------- | ------------------------------------------ | ----------------------------------------- |
| Overview | [PNG](overview-zoom-200-desktop-light.png) | [PNG](overview-zoom-200-desktop-dark.png) | [PNG](overview-zoom-200-compact-light.png) | [PNG](overview-zoom-200-compact-dark.png) |
| Restore  | [PNG](restore-zoom-200-desktop-light.png)  | [PNG](restore-zoom-200-desktop-dark.png)  | [PNG](restore-zoom-200-compact-light.png)  | [PNG](restore-zoom-200-compact-dark.png)  |

## Visual and functional review

- The harness measures document, container and element-level horizontal
  overflow across the light DOM and the app shadow root. All four profiles
  report zero horizontal overflow and no clipped content in Overview or Restore.
- Keyboard traversal reaches every section tab, the primary action, the Backup
  date select, the trial action and both download links; each focused control is
  fully inside the viewport. The compact dark Restore capture shows the focused
  recovery-instructions link with its focus ring.
- Scoped axe checks cover WCAG 2 A/AA and 2.1 A/AA with no serious or critical
  violations; section-tab motion is frozen before each snapshot for settled
  contrast. The harness aborts any request outside the synthetic fixture.
- Captures are viewport snapshots; lower content may require scrolling.

## Reproduction

From the repository root with existing project dependencies and Chromium installed:

```sh
npm run build:shared
npm run build -w @usecloud/backup
USECLOUD_CHROMIUM=/usr/bin/chromium USECLOUD_BACKUP_SCREENSHOTS=docs/design/evidence/backup-zoom-friendly node apps/backup/frontend/tests/zoom-friendly.mjs
```

The existing Backup frontend CI job runs the same harness using its Playwright
Chromium and does not regenerate committed screenshots.

## Limits

These 8 screenshots and functional assertions demonstrate synthetic presentation
only at 200% text zoom. They do not establish real repository availability,
successful backup, recovery, export or access to a recovery password. No claims
are made for full browser zoom, other zoom methods, custom OS text settings,
other browsers or user research.

The zoom fixture disables transitions and animations inside the Backup shadow
root throughout the scenario. Its axe results cover static states only.
The first-protection journey keeps motion enabled and waits for it to settle
before checking contrast.

## Section navigation before scrolling

Chromium 156 on Debian 13 with DejaVu Sans as the test process system font.
At 200% root text size, the original two-column layout overflowed the Overview
button by 8 CSS pixels in compact light mode. The responsive grid fits the
labels in one column at this width. The standard overflow checks reported zero
overflow in both themes after reflow. The hosted runner font was not verified.

[Compact light](sections-zoom-200-compact-light.png) · [Compact dark](sections-zoom-200-compact-dark.png) · [Desktop light](sections-zoom-200-desktop-light.png) · [Desktop dark](sections-zoom-200-desktop-dark.png)
