# Shared folder comparison

Chromium 156.0.8078.79, local Files Playwright Vite fixture, reduced motion.
Before uses d0155db8419465b17b18efdf7dfd94387dea6039. After uses this UI
with synthetic HTTP responses from compare-fixture.ts. Captured before the
final decoder-only aggregate size guard. No real files, gateway or service.
The wire was checked against e8cd9fecce38d4a6528a2d6aef1f14cbf92e7c2f.

Each light and dark set has six viewport captures. Open Projects → Details
and scroll to the actions (before, after). Choose Compare folders → Archive →
Use this folder (pair). Enable Check contents and press Compare (result).
Filter to Content differs (filtered), then compare again with a changed
response (changed). Filters use the existing result.

Normal desktop is 1440×900 and compact is 390×844. Narrow sets use 320×844.
Root doubles the CSS root text size. Zoom sets 200% via Chromium appearance
settings and checks innerWidth 160 and devicePixelRatio 2. The inspector
was checked for horizontal overflow at every capture. These are review
images, independent of canonical snapshots.
