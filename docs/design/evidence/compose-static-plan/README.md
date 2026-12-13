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

## After Design System 3 acceptance

The accepted DS3 main at 94e9fd215f3f77055be9f17a965bf75f4e4f4e9c
changes the surrounding shell and preview surfaces. The static plan uses the
same shared panel shape as the existing preview. The earlier eight captures
above remain historical.

| State                                  | Compact light                                     | Compact dark                                     | Desktop light                                     | Desktop dark                                     |
| -------------------------------------- | ------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------- | ------------------------------------------------ |
| Recognized subset                      | [PNG](ds3-static-plan-ready-compact-light.png)    | [PNG](ds3-static-plan-ready-compact-dark.png)    | [PNG](ds3-static-plan-ready-desktop-light.png)    | [PNG](ds3-static-plan-ready-desktop-dark.png)    |
| Conflicting port and unresolved volume | [PNG](ds3-static-plan-conflict-compact-light.png) | [PNG](ds3-static-plan-conflict-compact-dark.png) | [PNG](ds3-static-plan-conflict-desktop-light.png) | [PNG](ds3-static-plan-conflict-desktop-dark.png) |

The same eight browser scenarios pass using Chromium, including keyboard
focus, file selection, axe and the existing no-API-mutation assertion.
The production Core build reports 147.5 KiB initial JS gzip (150 KiB limit).
The Compose AST planner and its tests are unchanged from the reviewed
pre-DS3 revision.
