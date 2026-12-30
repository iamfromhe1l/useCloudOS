# Resource timeline placement

These captures supplement the 56 historical images one directory up. The earlier compact views show the previous placement. No golden files are updated.

- Production build 24c1a008 on main 5c3e2a05, synthetic Home, Chromium, light and dark. Open Technical details with Enter. At 320 and 390 px the timeline follows the system widgets, keeping Resources and Storage together. At 768, 1440 and 1920 px the hint points to System resources. Scroll the entry into view. Each fixture observed one initial resources GET.
- Forced colors show the stopped timeline after keyboard operation at physical width 320 with doubled root text or actual 200% Chromium zoom (160 CSS px). See resource-visibility.spec.ts.
- The compact long-hostname pair contains the old e2728966 actual and the original comparison image. Their 565-pixel mismatch was reproduced locally with Chromium 156.0.8078.4, RGB subpixel rendering and full hinting. The existing strict check passed on the corrected code. The baseline image is included for comparison only.
