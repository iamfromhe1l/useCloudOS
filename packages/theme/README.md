# @usecloud/theme

Framework-independent Material You DS3 style, host contract v1. Exports mode types, seed-based
cached role generation, apply/resolve helpers, shape/motion constants and CSS.

```ts
import { createThemeVariables, applyThemeVariables } from '@usecloud/theme'
```

CSS exports: @usecloud/theme/css (default dark/light roles), /tailwind (semantic
Tailwind theme mapping), /typography (type scale). Variables use --uc-primary,
--uc-on-primary, --uc-surface-container, --uc-on-surface, --uc-outline and other
Material/extended semantic roles. Workspace, shell, window, selection and focus
aliases derive from paired roles. A forest-harmonized HCT neutral palette and
seed-derived accent replace the prior calculation; persisted settings retain their
keys; the accepted palette checkpoint uses computed palette cache v5. Applications must not know role HEX values.

Core alone owns ThemeProvider, wallpaper extraction and mode preferences. Apps
inherit the resulting variables across Shadow boundaries and get resolved mode
through HostContext. Static fallback roles, dark/light seed generation and
bounded cache are tested. Local UI fonts remain Core's loading responsibility;
standalone consumers may provide those fonts or use documented system fallbacks.

Build with npm run build -w @usecloud/theme; inspect npm pack before publication.

The geometry contract adds semantic window, panel, control, row, overlay and shell
radii to the existing shape scale, with adjacent inner radii computed from the
outer radius minus the actual inset. See docs/design/ds3-geometry-contract.md.

### Shared type and control scale

The five Material families each expose large, medium and small roles.
The CSS shorthand (for example `--type-title-md`) includes weight, family,
size and line height. The Tailwind utility (`text-title-medium`) sets the same
size and line height while allowing an explicit weight. For compatibility,
`--type-label-lg` retains 1.4 while `text-label-large` uses the canonical 1.35.
Both entry points work without runtime imports.
Edit dimensions in `styles/typography.css`, then run `node scripts/sync-type-scale.mjs`
from this package to refresh the generated prefix in `styles/tokens.css`.
Preserve the existing display, heading, caption,
technical and metric aliases. See `docs/design/typography.md` in the repository.

The default control minimum is 2.75rem. Keep the hit area when tightening
desktop content. Panel, shell, overlay and window inner corners subtract the
inset from the outer radius, clamped at zero. A dialog uses a dedicated
24px inset at the default font size, giving a 4px concentric inset radius.
Independent child controls retain their own shape roles. Field hover
and press mix the foreground into an opaque tonal surface. Focus uses the
existing independent focus token. Disabled, invalid and selected states must
remain distinguishable with system colors.
