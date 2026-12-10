# Compose preview · browser evidence

Base: `2237946abcd0286d9057ed81406da613386f00e5` (`main`). Final captures
from the feature working tree using Chromium 156.0.8078.79 on Debian 13, with
`core/frontend/tests/compose-preview.spec.ts` and `USECLOUD_COMPOSE_EVIDENCE`.
The actual Core shell loaded the built Containers Custom Element; backend
responses were synthetic HTTP fixtures. No real Engine, Compose process,
container, install, mount or external connection was exercised.

## Capture matrix

Compact: 390 × 844. Desktop: 1440 × 900. All 36 PNGs are real browser captures, not mockups.
After independent review of `7aecd2ac65cd970eda3588a7160ccded53252f29`, the
full matrix was recaptured; 32 original states were rechecked and four
omitted/partial declaration captures added. All changed captures were visually reviewed.

| State                                   | Desktop light                                        | Desktop dark                                       | Compact light                                        | Compact dark                                       |
| --------------------------------------- | ---------------------------------------------------- | -------------------------------------------------- | ---------------------------------------------------- | -------------------------------------------------- |
| Entry                                   | [desktop light](entry-desktop-light.png)             | [desktop dark](entry-desktop-dark.png)             | [compact light](entry-compact-light.png)             | [compact dark](entry-compact-dark.png)             |
| Empty                                   | [desktop light](empty-desktop-light.png)             | [desktop dark](empty-desktop-dark.png)             | [compact light](empty-compact-light.png)             | [compact dark](empty-compact-dark.png)             |
| Local file loaded                       | [desktop light](file-loaded-desktop-light.png)       | [desktop dark](file-loaded-desktop-dark.png)       | [compact light](file-loaded-compact-light.png)       | [compact dark](file-loaded-compact-dark.png)       |
| Ready                                   | [desktop light](ready-desktop-light.png)             | [desktop dark](ready-desktop-dark.png)             | [compact light](ready-compact-light.png)             | [compact dark](ready-compact-dark.png)             |
| Multiple services and long declarations | [desktop light](multiple-services-desktop-light.png) | [desktop dark](multiple-services-desktop-dark.png) | [compact light](multiple-services-compact-light.png) | [compact dark](multiple-services-compact-dark.png) |
| Warnings                                | [desktop light](warning-desktop-light.png)           | [desktop dark](warning-desktop-dark.png)           | [compact light](warning-compact-light.png)           | [compact dark](warning-compact-dark.png)           |
| Omitted and partial declarations        | [desktop light](omitted-desktop-light.png)           | [desktop dark](omitted-desktop-dark.png)           | [compact light](omitted-compact-light.png)           | [compact dark](omitted-compact-dark.png)           |
| Malformed document                      | [desktop light](error-desktop-light.png)             | [desktop dark](error-desktop-dark.png)             | [compact light](error-compact-light.png)             | [compact dark](error-compact-dark.png)             |
| Oversized file                          | [desktop light](oversize-desktop-light.png)          | [desktop dark](oversize-desktop-dark.png)          | [compact light](oversize-compact-light.png)          | [compact dark](oversize-compact-dark.png)          |

## Scoped visual review

- Baseline: the existing Containers list was captured before implementation in
  both themes and sizes. The existing shell and list architecture were retained.
- Round 1: the initial editor obscured the empty state on compact, the form
  stretched unnecessarily on desktop, result surfaces lacked edges in dark,
  the source subtitle was ambiguous, and the file-loaded state was not explicit.
- Round 2: shortened the compact editor, used a compact empty panel, aligned
  columns at the top, added semantic card borders and a local file-loaded
  status. The new entry initially shortened the list's engine subtitle.
- Round 3: moved the entry to the existing list toolbar, preserving the
  subtitle and wrapping actions on compact; verified multi-service long values
  and the oversized file state. Reviewed all 32 captures in both themes.
  No horizontal overflow or overlap of shell controls was observed in the preview.

## Functional checks

- Eight scoped Playwright scenarios: paste, file selection, empty, valid,
  multi-service, ignored fields, invalid YAML, oversized local file, Clear,
  Back and re-entry, including a fixture with unavailable container list data.
  The review regression distinguishes missing, omitted and partially visible
  fields (image, ports, service volumes and named volumes), checks keyboard
  Tab/Enter/focus and leaves a filled, ready preview before re-entering the
  empty view. Unit tests confirm the ordinary 40/32/512 limits and exact UTF-8
  size boundary.
- Scoped axe: no serious or critical violations, with existing shell geometry
  assertions. No container API request observed while the preview was open.
- Containers unit tests: 19/19 including parser and ordinary form read-error
  and reset tests; Core unit tests: 28/28.
- Root ESLint, Core architecture graph, TypeScript, both builds, Core bundle
  budget and Storybook passed. YAML 2.9.1 is the already-locked version, with a
  direct app dependency. The preview is lazy; its production chunk is 38.44 KiB
  gzip and Core initial budgets are unchanged (JS 144.1, CSS 12.1, fonts 73.0 KiB).
- Existing Containers visual shell dark/light and Logs-navigation regression
  passed 12/12 in the four standard viewport sizes after intentionally
  refreshing the eight Containers list baselines for the new toolbar link.
  Four Containers long-value baselines were also refreshed and reviewed;
  the original unmodified overflow suite stops at an unrelated Home
  screenshot mismatch in this Chromium environment. This Home mismatch also
  occurs on the exact unmodified base in compact and desktop. Those Home
  baselines and all comparison thresholds were left unchanged.

The preview is not validation for deployment. Actual installation, package
conversion, engine behavior and permission changes are excluded.
