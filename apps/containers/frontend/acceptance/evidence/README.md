# Containers integration evidence

Captured from the compiled application through the Core route /apps/containers at bfbcf0ea29e4e4b78e2741c9b686105f728bcfd8, using synthetic GET responses in the project browser fixture. The 16 images cover inventory, activity with expanded technical details, stats and no matches. Desktop is 1440×900 and compact is 390×844. Both light and dark use the built-in moss seed. The browser was system Chromium; the outer shell and theme are the accepted main baseline.

To reproduce, build the shared workspaces and Containers. From the repository root run Playwright with the configuration at apps/containers/frontend/acceptance/playwright.config.ts and set CONTAINERS_BROWSER_EVIDENCE to an output directory. The default config uses Playwright's pinned browser.

The held #75 contributed UX requirements for activity-first details, labeled technical fields, reset focus, cached refresh errors and keyboard tabs in the shadow root. Reconcile its remaining scenarios and compare long-value screenshots when integrating. Preserve canonical snapshots until the reviewed shared foundation and shell are present. Package version, manifest, artifact digest and Core catalog promotion belong to the coordinated release.
