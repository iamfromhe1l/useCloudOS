# Local archive review · Store → Recipes

Local Chromium 156.0.8078.79, Linux, Vite, desktop 1440×900 and compact 390×844.
The browser opened /store, then Recipes, using store-recipe-fixture and an
intercepted synthetic administrator session. No real packages, accounts or services.

- before/ — fac2d75ec0f99b8a85a2a9ca8ec2135a78160f0a, Explore projects in view.
- entry/ — same route with Review releases in view.
- approval/ — empty form after exact lookup with no decision (dark).
- checked/ — recorded decision, explicit offline check and exact revision reread.
- root200/ — same result scrolled to Check archive at 200% CSS root text size.
  This is not browser zoom. The dialog scrolls vertically.

After captures use core/frontend/tests/store-release.cases.ts registered by
store-recipes.spec.ts. Run Playwright on that spec with compact and desktop
projects and grep 'Local release check|Release decisions|Release review'.
Local launch used /usr/bin/chromium and loopback port 5307. Browser HTTP
responses are synthetic. The application uses the Store release routes directly.
No native verification, signature generation, real installation or baseline update.
