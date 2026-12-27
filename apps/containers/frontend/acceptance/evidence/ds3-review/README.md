# Containers · service decisions

Synthetic Chromium fixtures on e8d291cd8332030a8ea7ce28eae3cec389724cb2 and this branch.
Each pair also has desktop-light, compact-light and compact-dark variants.
No actual Engine, operating system or clipboard data was used.

| Desktop dark | Before | After |
| --- | --- | --- |
| Filtered log | [Before](before-desktop-dark.png) | [After](after-desktop-dark.png) |
| Stale log | [Before](before-desktop-dark-stale-logs.png) | [After](after-desktop-dark-stale-logs.png) |
| Interruption | [Before](before-desktop-dark-confirmation.png) | [After](after-desktop-dark-confirmation.png) |
| Dependencies | [Before](before-dependencies-desktop-dark.png) | [After](after-dependencies-desktop-dark.png) |

Run the Playwright acceptance config with USECLOUD_LOG_EVIDENCE,
CONTAINERS_BROWSER_EVIDENCE and USECLOUD_COMPOSE_EVIDENCE set to the output folder.
The logs and dependency specs include an additional 200% text overflow check.
