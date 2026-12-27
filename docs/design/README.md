# useCloudOS Design Contract

STATUS: DESIGN SYSTEM 3.0 — ACCEPTED IN MAIN

useCloudOS is a personal cloud operating environment, not a web dashboard.

Core and official apps share one Material You / Material 3 Expressive identity
with desktop OS interaction, end-4 inspired shell composition and a calm,
compact layout for everyday household tasks.

Before any frontend UI change, read `docs/design/*` starting here. Apply the
[required feature design gate](quality-bar.md#required-feature-design-gate)
from the first implementation through independent DESIGN PASS. DS3 changes
visual composition and interaction. Platform boundaries remain frozen.

The [DS3 shared contract](ds3-foundation.md) was accepted in main through
PR #109. DS2 screenshots and previous audits are historical evidence.
Source versions alone do not confirm a package release or signed clean
installation. Native upgrade qualification is deferred.

## Authoritative contract

- [Foundations](foundations.md): density and design vocabulary.
- [Color](color.md), [shape](shape.md), [spacing](spacing.md),
  [typography](typography.md), [motion](motion.md).
- [Shell](shell.md), [windows](windows.md), [Home](home.md).
- [Components](components.md), [interaction](interaction.md),
  [loading and feedback](loading-feedback.md).
- [Files](files.md), [Store](store.md), [Compose preview](compose-preview.md),
  [Storage overview](storage-overview.md),
  [Catalog recipes](catalog-recipes.md), [GitHub importer preview](github-importer-preview.md),
  [Setup profile preview](profile-preview.md), [responsive](responsive.md).
- [Architecture](architecture.md), [performance](performance.md),
  [quality bar](quality-bar.md), [historical audit](audit-v2.md).

## Application UI integration

Core owns wallpaper, desktop, SystemBar, Dock, utility layers and outer AppWindow.
An application owns content. Trusted Custom Elements inherit --uc-* tokens into
Shadow DOM; they never recreate shell chrome or import Core private source.
Official apps use @usecloud/ui; domain UI stays in its owning app.

No generic SaaS layouts, page-wide marketing headers, text-navbar docks,
functional emoji, native color pickers or pretend controls. A title is not an
action. Right-click always has a keyboard/touch-accessible alternative.
UI work requires reviewed real-browser screenshots, not only passing tests.
