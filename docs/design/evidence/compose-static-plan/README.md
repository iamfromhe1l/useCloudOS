# Static Compose plan evidence

Eight actual Chromium captures through the existing Containers → Compose
preview route, using synthetic HTTP responses and fictional Compose YAML.
The accepted historical preview evidence remains unchanged.

| State                                  | Compact light                                 | Compact dark                                 | Desktop light                                 | Desktop dark                                 |
| -------------------------------------- | --------------------------------------------- | -------------------------------------------- | --------------------------------------------- | -------------------------------------------- |
| Recognized subset                      | [PNG](static-plan-ready-compact-light.png)    | [PNG](static-plan-ready-compact-dark.png)    | [PNG](static-plan-ready-desktop-light.png)    | [PNG](static-plan-ready-desktop-dark.png)    |
| Conflicting port and unresolved volume | [PNG](static-plan-conflict-compact-light.png) | [PNG](static-plan-conflict-compact-dark.png) | [PNG](static-plan-conflict-desktop-light.png) | [PNG](static-plan-conflict-desktop-dark.png) |

Desktop is 1440 × 900, compact 390 × 844. The fixture exercises local file input,
keyboard activation and focus, clearing, invalid and oversized inputs,
exclusions and the preview when the simulated Engine is unavailable. Axe and
shell geometry assertions are retained. There is no real Docker/Compose
invocation, registry access or deployment.
