# Store friendly details

Real browser captures of synthetic catalog and registry fixtures: unsigned
Files (install), signed Containers (update), verified Containers (installed).
All requests are local fixture reads; no application install/update or package
operation was executed for these captures. The declared author and publisher
names are intentionally distinct. These are documentation examples, not
replacement visual-regression baselines.

Browser: Chromium 156 (HeadlessChrome/156.0.8078.4) on Windows NT 10.0, captured
2026-12-10 with the repository's Playwright toolchain (Playwright 1.64.1, pinned
chromium-1248) and no local executable override. This recapture supersedes the
earlier set, which mixed Debian Linux desktop captures with Windows compact
captures. The desktop rows were re-taken after the semantic reading-order fix and
preserve the established desktop layout and spacing; the recapture reflects the
Windows rendering environment. CI retains the pinned browser and unchanged test
gates. Each row captures the opening overview, publisher/trust section and the
requested-access section after scrolling in the application.

| State     | Viewport | Theme | Overview                                    | Trust                                    | Access                                    |
| --------- | -------- | ----- | ------------------------------------------- | ---------------------------------------- | ----------------------------------------- |
| install   | compact  | light | [PNG](install-compact-light-overview.png)   | [PNG](install-compact-light-trust.png)   | [PNG](install-compact-light-access.png)   |
| install   | compact  | dark  | [PNG](install-compact-dark-overview.png)    | [PNG](install-compact-dark-trust.png)    | [PNG](install-compact-dark-access.png)    |
| install   | desktop  | light | [PNG](install-desktop-light-overview.png)   | [PNG](install-desktop-light-trust.png)   | [PNG](install-desktop-light-access.png)   |
| install   | desktop  | dark  | [PNG](install-desktop-dark-overview.png)    | [PNG](install-desktop-dark-trust.png)    | [PNG](install-desktop-dark-access.png)    |
| update    | compact  | light | [PNG](update-compact-light-overview.png)    | [PNG](update-compact-light-trust.png)    | [PNG](update-compact-light-access.png)    |
| update    | compact  | dark  | [PNG](update-compact-dark-overview.png)     | [PNG](update-compact-dark-trust.png)     | [PNG](update-compact-dark-access.png)     |
| update    | desktop  | light | [PNG](update-desktop-light-overview.png)    | [PNG](update-desktop-light-trust.png)    | [PNG](update-desktop-light-access.png)    |
| update    | desktop  | dark  | [PNG](update-desktop-dark-overview.png)     | [PNG](update-desktop-dark-trust.png)     | [PNG](update-desktop-dark-access.png)     |
| installed | compact  | light | [PNG](installed-compact-light-overview.png) | [PNG](installed-compact-light-trust.png) | [PNG](installed-compact-light-access.png) |
| installed | compact  | dark  | [PNG](installed-compact-dark-overview.png)  | [PNG](installed-compact-dark-trust.png)  | [PNG](installed-compact-dark-access.png)  |
| installed | desktop  | light | [PNG](installed-desktop-light-overview.png) | [PNG](installed-desktop-light-trust.png) | [PNG](installed-desktop-light-access.png) |
| installed | desktop  | dark  | [PNG](installed-desktop-dark-overview.png)  | [PNG](installed-desktop-dark-trust.png)  | [PNG](installed-desktop-dark-access.png)  |

## Read failures and recovery

A separate local read-only fixture opens the detail of an actually installed
application while its registry request is pending, returns 503 without a
cache, recovers, then simulates a cached registry 503 and a cached catalog 503
while the detail remains open. Retry restores confirmed status. The initial
shell has no registered applications until the registry recovers; this is
existing behavior, not a change to shell navigation. Both the warning banner
and the last-known verification/access details are captured.

| Viewport | Theme | Pending                                      | Unavailable                                      | Cached registry                                      | Cached catalog                                      | Last-known trust/access                                   | Recovered                                      |
| -------- | ----- | -------------------------------------------- | ------------------------------------------------ | ---------------------------------------------------- | --------------------------------------------------- | --------------------------------------------------------- | ---------------------------------------------- |
| compact  | light | [PNG](unconfirmed-compact-light-pending.png) | [PNG](unconfirmed-compact-light-unavailable.png) | [PNG](unconfirmed-compact-light-cached-registry.png) | [PNG](unconfirmed-compact-light-cached-catalog.png) | [PNG](unconfirmed-compact-light-cached-catalog-trust.png) | [PNG](unconfirmed-compact-light-recovered.png) |
| compact  | dark  | [PNG](unconfirmed-compact-dark-pending.png)  | [PNG](unconfirmed-compact-dark-unavailable.png)  | [PNG](unconfirmed-compact-dark-cached-registry.png)  | [PNG](unconfirmed-compact-dark-cached-catalog.png)  | [PNG](unconfirmed-compact-dark-cached-catalog-trust.png)  | [PNG](unconfirmed-compact-dark-recovered.png)  |
| desktop  | light | [PNG](unconfirmed-desktop-light-pending.png) | [PNG](unconfirmed-desktop-light-unavailable.png) | [PNG](unconfirmed-desktop-light-cached-registry.png) | [PNG](unconfirmed-desktop-light-cached-catalog.png) | [PNG](unconfirmed-desktop-light-cached-catalog-trust.png) | [PNG](unconfirmed-desktop-light-recovered.png) |
| desktop  | dark  | [PNG](unconfirmed-desktop-dark-pending.png)  | [PNG](unconfirmed-desktop-dark-unavailable.png)  | [PNG](unconfirmed-desktop-dark-cached-registry.png)  | [PNG](unconfirmed-desktop-dark-cached-catalog.png)  | [PNG](unconfirmed-desktop-dark-cached-catalog-trust.png)  | [PNG](unconfirmed-desktop-dark-recovered.png)  |
