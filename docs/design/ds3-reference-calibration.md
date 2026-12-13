# DS3 reference calibration (shared foundation)

Base 35e8fcc969b51aeb4b0e57396071ce76d1dce4e3. Root compared actual
1536×961 capture with original source; this pass follows those precise
observations. Originals inaccessible here; no additional retrieval.

Canonical shared scale: body lg/md/sm 17/16/15px, labels lg/md 15/14px,
title lg/md 20/18px, caption 13px. Both CSS typography shorthands and
Tailwind theme text tokens use the same scale. No root zoom. Window title
24px and icon plate 48px on desktop; compact title 20px / icon plate 40px.
Native 44px minimum controls unchanged.

Glass alpha dark fill 78%, pane 60%; light fill 87%, pane 74%; neutral
edge 23%. Blur remains 28px on single non-ancestor AppWindow visual layer;
nested panes are translucent without additional filter. Reduced
transparency (OS, forced, explicit) still opaque and no blur. No HostContext,
AppLayout API, palette generation, backend or permission changes.
