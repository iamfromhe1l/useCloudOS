# Store friendly details

Real browser captures of synthetic catalog and registry fixtures: unsigned
Files (install), signed Containers (update), verified Containers (installed).
All requests are local fixture reads; no application install/update or package
operation was executed for these captures. The declared author and publisher
names are intentionally distinct. These are documentation examples, not
replacement visual-regression baselines.

Browser: Chromium 156 on Debian Linux, using the existing Playwright projects
and an uncommitted local executable override. CI retains the pinned browser and
unchanged test gates. Each row captures the opening overview, publisher/trust
section and the requested-access section after scrolling in the application.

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
