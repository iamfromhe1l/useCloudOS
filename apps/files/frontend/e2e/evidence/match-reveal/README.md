# Show in folder

Synthetic Shared storage, read-only host, Vite Files fixture and local Chromium 156.0.8078.79. All captures use reduced motion. Comparison covers 390 × 844 and 1440 × 900 in light and dark. The two extra profiles swap the theme in a temporary test configuration. These are diagnostic images outside the visual regression baselines.

- Before uses revision `485eb03df60677481026cb00f9c4c99a69338fdf` and stops at the filtered comparison. After uses the same snapshot of Projects versus Archive. The left and right entries of `Notes/Trip to 京都.txt` have equal lengths and different reported contents.
- Results show the actions. Left and right show the current parent listing with keyboard focus on Back to results. Browse folder leaves the report for Files navigation. The listing verifies the exact path, kind and file size. It cannot prove file identity or unchanged contents.
- Root and zoom use duplicate results with a 320 px viewport. Root doubles text size. Zoom uses Chromium’s 200% setting with a measured width of 160 CSS px. Action and listing show the keyboard journey. Forced captures the same listing with forced colors active.

Run `npm run test:e2e -w @usecloud/files -- match-reveal.spec.ts` after building shared packages and installing the locked browser. The tests use intercepted synthetic HTTP, including held replies and permission changes. They do not exercise the production gateway or read actual files. Verify the images with `sha256sum -c SHA256SUMS`.
