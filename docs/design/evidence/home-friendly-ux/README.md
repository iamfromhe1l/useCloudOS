# Home friendly UX – synthetic browser evidence

Base: `5f089b0fb0de9ef524b3cb7368a8f01535bb3a6f`. Captures from actual Chromium
rendering against local Playwright HTTP fixtures, fixed clock and existing theme
seed. Compact is exactly 390×844; desktop 1440×900. Technical disclosure may
scroll within the workspace; its screenshot records the initial expanded view.
No real host availability, disk usage, application installation or management
operation was tested.

| State | Desktop light | Desktop dark | Compact light | Compact dark |
| --- | --- | --- | --- | --- |
| Everyday overview | [desktop light](../../../../core/frontend/tests/__screenshots__/desktop/home-friendly-light.png) | [desktop dark](../../../../core/frontend/tests/__screenshots__/desktop/home-friendly-dark.png) | [compact light](../../../../core/frontend/tests/__screenshots__/compact/home-friendly-light.png) | [compact dark](../../../../core/frontend/tests/__screenshots__/compact/home-friendly-dark.png) |
| Technical disclosure (initial expanded viewport) | [desktop light](../../../../core/frontend/tests/__screenshots__/desktop/home-details-light.png) | [desktop dark](../../../../core/frontend/tests/__screenshots__/desktop/home-details-dark.png) | [compact light](../../../../core/frontend/tests/__screenshots__/compact/home-details-light.png) | [compact dark](../../../../core/frontend/tests/__screenshots__/compact/home-details-dark.png) |
| Clean registry, unknown data capacity | [desktop light](../../../../core/frontend/tests/__screenshots__/desktop/home-clean-light.png) | [desktop dark](../../../../core/frontend/tests/__screenshots__/desktop/home-clean-dark.png) | [compact light](../../../../core/frontend/tests/__screenshots__/compact/home-clean-light.png) | [compact dark](../../../../core/frontend/tests/__screenshots__/compact/home-clean-dark.png) |
| Unavailable query responses | [desktop light](../../../../core/frontend/tests/__screenshots__/desktop/home-unavailable-light.png) | [desktop dark](../../../../core/frontend/tests/__screenshots__/desktop/home-unavailable-dark.png) | [compact light](../../../../core/frontend/tests/__screenshots__/compact/home-unavailable-light.png) | [compact dark](../../../../core/frontend/tests/__screenshots__/compact/home-unavailable-dark.png) |
| Cached registry refresh failed | [desktop light](../../../../core/frontend/tests/__screenshots__/desktop/home-cached-light.png) | [desktop dark](../../../../core/frontend/tests/__screenshots__/desktop/home-cached-dark.png) | [compact light](../../../../core/frontend/tests/__screenshots__/compact/home-cached-light.png) | [compact dark](../../../../core/frontend/tests/__screenshots__/compact/home-cached-dark.png) |

Browser spec: [home-friendly-ux.spec.ts](../../../../core/frontend/tests/home-friendly-ux.spec.ts). Existing Home visual, geometry and long-value regressions remain; overlays rendered over Home have updated visual references because the underlying page intentionally changed.

Review follow-up: unavailable captures show keyboard-operable Retry actions; cached registry captures show preserved launchers with a last-known warning. The browser suite delays each retry response, checks inert pending behavior and focus retention, and exercises automatic registry recovery. The existing Storage frontend PR job runs the Home suite, geometry and long Home values across all four viewport projects (both themes in the Home suite).
