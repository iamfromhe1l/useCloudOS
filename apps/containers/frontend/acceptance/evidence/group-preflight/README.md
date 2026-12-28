# Offline group requirements

Chromium, synthetic shell, Containers → Compose preview. Compare [before](before/) on 3a08c50a52386be99ce27d34c65b23babb5931fd with [after](after/). Each set includes desktop and compact in both themes.

| Step                                                                | Before                                               | After                                               |
| ------------------------------------------------------------------- | ---------------------------------------------------- | --------------------------------------------------- |
| Built-in profile, incompatible architecture and overlapping storage | [Desktop dark](before/built-in-desktop-dark.png)     | [Desktop dark](after/built-in-desktop-dark.png)     |
| Pinned candidate with unknown placement                             | [Compact light](before/preflight-compact-light.png)  | [Compact light](after/preflight-compact-light.png)  |
| Outstanding requirements                                            | [Compact dark](before/requirements-compact-dark.png) | [Compact dark](after/requirements-compact-dark.png) |

The test uses only the repository candidate fixture and built-in profile. No host probes, live upstream assets, engine, service launch or installation. The 200% text check runs separately from the screenshots.
