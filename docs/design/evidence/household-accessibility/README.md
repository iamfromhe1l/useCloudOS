# Household accessibility audit evidence (UC-081)

Read-only accessibility audit of the existing Home and Store surfaces against the
roadmap A1 household milestone. Synthetic fixtures only (no live installations, no
real disk measurements, no network or security testing). The audit checks compact
390×844 and desktop 1440×900 in light and dark for: long app names/descriptions,
keyboard reachability and activation, 200% text zoom, and forced colors.

Method: Playwright (`core/frontend/tests/household-accessibility.spec.ts`) with a
self-contained synthetic backend (`tests/household-fixtures.ts`). Each run asserts
no horizontal overflow (document and workspace), an axe WCAG 2.1 A/AA scan filtered
to serious/critical, keyboard Tab reachability plus Enter activation, and a visible
focus outline under `forcedColors: active`. 200% zoom is emulated by doubling the
root font size (the design is rem-based).

## Honest result

No concrete accessibility or layout defect was found that required a UI change:

- axe reported no serious/critical violations on Home and Store in either theme.
- No horizontal overflow at 390px or 1440px, including with the long fixture name.
- The launcher and search field are reachable by keyboard Tab and activate with
  Enter; the Technical details disclosure and Store Back button work by keyboard.
- Forced colors renders a visible focus outline (≥2px) and ButtonText borders.

Two cosmetic artifacts were observed at 200% zoom on compact and are documented
rather than "fixed", because they are inherent to the fixed compact launcher grid
and fixed search width and cause no overflow or functional loss:

- A very long launcher name breaks mid-word inside the narrow 4-column compact grid.
- The Store search placeholder is clipped by the fixed-width input at 200% zoom.

Fixing either would require redesigning the frozen compact layout, which is out of
scope for this audit. Desktop 1440px renders both cleanly at 200% zoom.

`visual_review=done` — captured screenshots were reviewed in this session (agent),
dark and light, compact and desktop.

| Scenario                              | Compact light              | Compact dark               | Desktop light              | Desktop dark               |
| ------------------------------------- | -------------------------- | -------------------------- | -------------------------- | -------------------------- |
| Home, long launcher name              | [PNG](home-light-compact.png)   | [PNG](home-dark-compact.png)   | [PNG](home-light-desktop.png)   | [PNG](home-dark-desktop.png)   |
| Home, Technical details expanded      | [PNG](home-details-light-compact.png) | [PNG](home-details-dark-compact.png) | [PNG](home-details-light-desktop.png) | [PNG](home-details-dark-desktop.png) |
| Store, long catalog card              | [PNG](store-light-compact.png)   | [PNG](store-dark-compact.png)   | [PNG](store-light-desktop.png)   | [PNG](store-dark-desktop.png)   |
| Store, detail view                    | [PNG](store-detail-light-compact.png) | [PNG](store-detail-dark-compact.png) | [PNG](store-detail-light-desktop.png) | [PNG](store-detail-dark-desktop.png) |
| Home + Store, 200% text zoom (dark)   | [PNG](home-zoom-200-compact.png) / [PNG](store-zoom-200-compact.png) | — | [PNG](home-zoom-200-desktop.png) / [PNG](store-zoom-200-desktop.png) | — |
| Home + Store, forced colors (dark)    | [PNG](home-forced-colors-compact.png) / [PNG](store-forced-colors-compact.png) | — | [PNG](home-forced-colors-desktop.png) / [PNG](store-forced-colors-desktop.png) | — |