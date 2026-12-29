# Typography

Roboto Flex is the UI face. JetBrains Mono supports technical IDs, ports,
kernel versions and logs. Preserve Material Symbols Rounded for functional icons.

## Material roles on the web

The values below are CSS pixels at a 16px root and unitless line heights,
ordered large, medium and small. These are responsive product defaults.
The role families follow [Material 3 in Compose](https://developer.android.com/develop/ui/compose/designsystems/material3).
Android sp and dp do not set web dimensions.

| Family   | Large   | Medium   | Small     | Shorthand weight |
| -------- | ------- | -------- | --------- | ---------------- |
| Display  | 40/1.15 | 36/1.15  | 32/1.2    | 650              |
| Headline | 32/1.15 | 26.4/1.2 | 21.6/1.25 | 650              |
| Title    | 20/1.35 | 18/1.4   | 16/1.4    | 650              |
| Body     | 17/1.5  | 16/1.5   | 15/1.45   | 400              |
| Label    | 15/1.35 | 14/1.35  | 13/1.4    | 600              |

Use display sparingly for system moments. App windows use titles. Body
carries reading content, labels identify actions and short metadata.
The heading alias remains 24/1.25, caption 13/1.4, monospace 13–14/1.5
and metrics 34/1.1 or 48/1.05. Allow technical properties to wrap, retain full
accessible names on truncated rows and give logs their own two-axis scrolling.

`packages/theme/styles/typography.css` owns the dimensions. Run
`node packages/theme/scripts/sync-type-scale.mjs` after editing the scale to keep
the standalone Tailwind entry in sync without additional browser requests.
`typography.css` exposes complete font shorthands and `tokens.css` maps the same
dimensions to Tailwind utilities. Existing utilities keep their line heights.
The compatibility shorthand `--type-label-lg` retains 1.4 to preserve existing
shell and application geometry. The canonical `--type-label-lg-line` and
`text-label-large` utility retain 1.35.
Previously unresolved `text-title-small` now has a defined size and line height.
The small label alias now resolves in the update comparison metadata. Keep
warning and risk values visible alongside these labels at all text sizes.

## Foundation decisions

The [Material components catalog](https://m3.material.io/components) and the
[Compose accessibility guidance](https://developer.android.com/develop/ui/compose/accessibility/api-defaults)
inform these choices. Use the 15 baseline roles and emphasize the selected
or primary item with the existing weight utilities. Avoid increasing every
label's weight. The first fallback faces after Roboto Flex are locally available
Roboto and Noto Sans. Keep Roboto Flex and Material Symbols license notices.

- Preserve the established 44px fine-pointer control minimum, including
  compact desktop icons. Shrinking existing controls to a 40px visual default
  would also shrink their targets. Coarse pointers get 48px icon targets.
  Existing button padding adapts to available space up to 16px. A connected
  selection group keeps the SegmentedControl public API and keyboard semantics.
- Large, XL and XXL radii are 20, 32 and 48px at the default root. Keep the
  published 28px extra-large role for windows and dialogs. A dialog can shrink
  below 280px only when needed to preserve viewport margins. A 560px cap,
  24px inset, 16px content gaps and separate wrapping actions support reflow.
- Use opaque surface-container-high for dialogs and compact metrics. Reserve
  the scrim for modality and elevation shadows for the explicit elevated
  button. Focus remains visible independently of selection and state color.
- New text inputs opt into a moving inner label. Old TextField callers retain
  their external label until a whole form can migrate together. Keep the
  native select and its platform picker. New fields change state without
  relying on motion. Field transitions respect reduced motion.
