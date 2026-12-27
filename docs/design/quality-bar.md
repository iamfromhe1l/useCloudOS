# Production visual quality bar

Run the real application before editing. Capture Home, Files, Store, Settings,
Containers/details, Control Center and Login at compact/tablet/expanded and
dark/light. Review loading/empty/error, menus, long content and focus as well.

After implementation perform at least three serious browser review rounds:
capture → identify the five largest issues → fix → recapture. Record evidence
in audit-v2.md. Passing tests alone is not visual approval. Never regenerate
screenshots just to hide a regression.

Acceptance: obvious location/action/selection/running/pending/disabled states;
real Close/Back; no shell overlap/horizontal overflow; expressive generated
tones and deliberate shape; no fake controls. Responsive is composition, not
desktop scaled down. axe serious/critical = 0. Format/lint/FSD/cycles/typecheck,
unit/build/budget/Storybook/public tarball consumer and Playwright must pass.

## Required feature design gate

Every feature needs a separate DESIGN PASS before integration. Start with the
existing DS3 components, semantic color pairs, shapes and Material Symbols.
Use a 19px view title, 16px section titles, 15px body at 1.5 line height and
13px secondary text at default scale. Reserve mono for technical values.
Support text scaling without fixed-height clipping.

Replace instruction walls with short labelled steps, grouped values and clear
states. Give each task one primary action. Put secondary help and diagnostics
behind accessible disclosure. Never hide permissions, exact destinations,
critical warnings, errors or unconfirmed status. Pair icons with labels and
avoid duplicate launch actions.

Attach real before/after Chromium screenshots for dark desktop, light and
compact layouts. Include relevant pending, denied and recovery states,
keyboard focus, axe and 200% reflow checks. Record the source SHA and fixture.
Keep strict visual thresholds intact. CI success alone cannot grant DESIGN PASS.
