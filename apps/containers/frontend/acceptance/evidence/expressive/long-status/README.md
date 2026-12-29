# Verbose workload status

Synthetic Core route /apps/containers with the long-value fixture from core/frontend/tests/overflow.spec.ts.
Before uses the Containers build from 3534c7cfb77254e3673d0227949d5c0a80396699, identical frontend source to 38e47664758c5849576caba780231a63073ae89a.
After uses abba1e8a9292dd2b4d34f70592d6899c4dbd4ab6. Both use the same Core shell and local Chromium 156.0.8078.79. No Docker.
Tiny, compact, medium, desktop and large widths are 320, 390, 768, 1440 and 1920 CSS px.
Zoom uses browser 200% and text uses root 200% separately. Row captures scroll the workload into view.
Open captures follow keyboard expansion. These PNGs are review evidence only and do not replace canonical baselines.

| Width | Row height before → after | Stop Y before → after (CSS px) |
| ----- | ------------------------- | ------------------------------ |
| 320   | 420 → 163                 | 875–919 → 566–610              |
| 390   | 655 → 163                 | 736–780 → 464–508              |
| 768   | 576 → 125                 | 694–738 → 443–487              |
| 1440  | 424 → 127                 | 602–646 → 429–473              |
| 1920  | 271 → 127                 | 526–570 → 429–473              |
