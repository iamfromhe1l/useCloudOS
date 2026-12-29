# Core entry reflow

Production Core builds captured in local Chromium 156.0.8078.79, using synthetic routes and reduced motion. Before `8c87cccb914e26c2be2dd1ff125bb50350062da8`. After `98eb12be9d9d33c0cb7c804d1f6f89ec59eb4e59`. No canonical baselines are included here.

- **gate** — session GET returns 503. Retry by keyboard.
- **login** — the next GET returns 401. The sign-in screen stays outside the shell.
- **center** — reload with a synthetic signed-in session, open Control Center with Enter and wait for Responding.

Each state has dark and light pairs. Root uses 200% document text at 320 and 390 px. Zoom sets Chromium page zoom to 200% on physical 320 and 390 px viewports (160 and 195 CSS px). Forced combines 320 px, 200% root text and forced colors. Normal uses 390 and 1440 px at 100%. All twelve normal pairs have identical RGB pixels across the two builds.

At 320 px with double text the sign-in document falls from 340 to 320 px wide. The panel's 416 px scroll width fits its 286 px interior after reflow. The connection title previously needed 203 px inside 154 px and now fits. At 390 px the panel fits its 356 px interior.

Run `sha256sum -c SHA256SUMS` here. In `geometry.txt`, vw and doc are viewport and document widths. Rect lists client width, scroll width, rounded left and right edges in CSS pixels. Nodes lists element overflows above one pixel. Split lists whitespace-delimited fixture words spanning multiple text rectangles. Captures show the initial scroll position. Keyboard checks cover the controls below the fold.
