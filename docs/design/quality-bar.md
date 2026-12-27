# Production visual quality bar

## Review workflow

Run the real application before editing. Capture the affected paths, including
loading, empty, error, menu, long-content and focus states where applicable.
For major redesigns, cover Home, Files, Store, Settings, Containers/details,
Control Center and Login in compact, tablet and expanded layouts in both themes.
Perform at least three browser review rounds. Identify the five largest issues,
fix them and recapture. Record new evidence with the change and preserve the
[historical audit](audit-v2.md).

Keep location, selection, running, pending and disabled states distinguishable.
Verify Close and Back, shell clearance and horizontal reflow. Compose each
layout for its available space. Use generated tones and purposeful shapes.
Never present decorative elements as controls.

Require zero serious or critical axe findings. Keep format, lint, FSD, cycle,
type, unit, build, budget, Storybook, public tarball consumer and Playwright
checks intact. Never regenerate screenshots to hide a regression.

## Required feature design gate

Every UI feature in Core and official apps must follow the
[DS3 contract](README.md) from its first implementation. Use existing
Material You / Material 3 Expressive components, semantic color pairs, shapes
and Material Symbols. Follow the [semantic typography scale](typography.md).
Use a 19px view title, 16px section titles, 15px body at 1.5 line height and
13px secondary text at default scale. Reserve mono for technical values.
Support text scaling without fixed-height clipping.

Replace instruction walls with short labelled steps, grouped values and clear
states. Give each task one primary action. Put secondary help and diagnostics
behind accessible disclosure. Never hide permissions, exact destinations,
critical warnings, errors or unconfirmed status. Pair icons with labels and
avoid duplicate launch actions.

Attach matching before/after Chromium screenshots of the real user path at
1440 × 900 desktop and 390 × 844 compact in both dark and light. Record the
source SHA and fixture for each version. Show relevant pending, denied and
recovery states. Verify keyboard navigation, visible focus and feedback, axe
and reflow at 200% zoom. Label text-only scaling separately from browser zoom.

An independent reviewer must compare the evidence and record a separate
DESIGN PASS before integration. If evidence is missing or the result obscures
an action or status, keep the design review open. Preserve strict visual
thresholds. Passing CI or architecture review cannot grant DESIGN PASS.
