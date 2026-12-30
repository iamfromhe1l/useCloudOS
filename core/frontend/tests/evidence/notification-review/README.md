# Control Center notifications

Production builds in Chromium against synthetic HTTP fixtures only. The server remains responsible for selecting personal and global events. These images are review material, not screenshot baselines.

- Before uses 02cf142c61913fe84a89e446d6d596cc991c6038. For the paired empty and populated captures, navigate to Home separately for each list, open Control Center, wait for fonts and scroll the notification section into view. Both builds use the same two identical messages from different apps and a longer third message.
- After also includes the keyboard, disclosure, denial and reflow captures from `tests/notification-review.ts` via `control-center-honest-status.spec.ts`. The expansion test includes a literal search and URL-shaped text rendered as text.
- Normal compact and desktop profiles are 390 × 844 and 1440 × 900. In root and zoom captures these projects exercise physical widths of 320 and 390 respectively. Root doubles the document font size. Zoom uses Chromium's 200% default page zoom and checks widths of 160 and 195 CSS pixels. Active means forced colors, none means ordinary colors. Both use reduced motion.
- The account change test uses the existing session refresh and shell reload. The client observes the confirmed user ID and role, not an independent server session generation. No external accounts or notification delivery services participate.

Run `sha256sum -c SHA256SUMS` from this directory to verify the images.

The two supplementary `after/mixed-light-*.png` captures use the production build after the session checks were added. Run the mixed-text case in `tests/notification-session.ts` through the same Control Center spec. The second row contains only whitespace. “No message text” marks that absence while keeping its source, timestamp and position. The other 48 images are historical captures.

Each list read checks the session before and after receiving data. The separate scheduled shell check hides the controls temporarily and restores filters, expansion and keyboard focus for the same confirmed identity unless the user moved focus. These transitions are tested with held responses. Static images alone do not establish isolation.
