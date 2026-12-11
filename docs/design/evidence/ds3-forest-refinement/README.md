# DS3 dark forest refinement — UC-115-I

Owner feedback: Home #102 looked too flat and nearly brown/black. This
follow-up changes **shared palette only**, from the B1 checkpoint
`47f5255383c664615be10bb6a0e162fd362b8b5a` to source
`e45bbe780e1d5cff56ad8e530065308a7434d9ad`. One existing HCT role calculation;
no override CSS, alternative theme or added dependency. Light fallback is
byte-identical. Dark palette cache v4 invalidates v2/v3 computed values while
preserving the selected seed and mode. More visible forest surfaces and soft
lime/sage pairings remain contrast tested; see the shared contract.

## Actual consumer check

At test time the remote integration branch was still exactly main
`6fc74ab4b6bb32cf8924cc2b9404c7a6e3a663fd`: a real remote integration merge had
not occurred. Independently assembled a temporary scratch source tree from D's
exact #102 head `cfec8d0ee573705370aa711a095001bef0b393d2`, using the actual
B1 `packages/theme` and `packages/ui` source tree from `e45bbe7` (no consumer
changes). Built locked workspace shared packages and launched its real Core
Vite route `/`. No changes to D's or integration branch; no deploy or real API.
Existing `mockBackend` test fixture gives a synthetic installed Containers app,
Store, Settings, server response and 30 GB available at /data. No app/host
operations. The result illustrates the palette in D's **previous** Home
composition, not the owner-approved final Home design.

- [Actual Home dark, 1440×900, default Moss](home-dark-combined.png)
- [Actual Home light, 1440×900, default Moss](home-light-combined.png)
- [Exact browser-computed role values](results.json)

Chromium 156.0.8078.79, DPR 1, reduced motion, fixed 09:41 UTC, local font
assets. Both Home routes loaded actual theme seed/mode and server responding,
no page errors or horizontal overflow. Dark cards/sidebar/dock visibly forest;
old Home layout/icon size/visual fidelity remain D's responsibility. Use
existing paired solid roles for stronger launcher plates where appropriate,
not a second local palette. The light screenshot retains light values.

## Exact combined checks

- Locked dependencies and shared build: pass.
- Theme 11/11 (contrast four seeds × both modes, hue/tonal ordering, v4 cache,
  static default parity); UI 14/14.
- Core typecheck, production build and unchanged bundle budget: pass; initial
  JS 145.7 KiB gzip /150, CSS 13.3 KiB /40, locale fonts 73 KiB /150.
- Changed files format/lint passed. Earlier broad foundation evidence is
  retained at its earlier exact SHA, not relabeled as this checkpoint.
- C still needs visual review of accepted original PNGs and the final D/B2
  integration. This was not a complete route/CI/accessibility re-audit.
