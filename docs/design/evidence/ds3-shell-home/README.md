# DS3 shell and Home browser evidence

Latest populated Home in both themes and sizes: [installed app shortcut surfaces](shortcut-surfaces/README.md).

The populated Home and launched window at shell source af4a163 are in [populated-window-chrome](populated-window-chrome/README.md). The [keyboard focus images](window-chrome/) use a one-app registry. The evidence below records earlier stages.

Historical source: 30f556387c6b1fa32ad4865ad3d27f43e250dc96. Captures use the Core frontend at its normal browser entry point with the repository's synthetic API fixtures. No user account or NAS was involved.

- [Desktop Home, forest theme](navigation/desktop-dark-moss-home.png) and [compact Home, light theme](navigation/compact-light-moss-home.png).
- [Control Center](navigation/desktop-dark-moss-controls.png), [application window](navigation/desktop-light-lavender-window.png) and [sign-in](navigation/compact-dark-lavender-login.png).
- The navigation directory covers 1440×900 and 390×844, light and dark, moss and lavender seeds, across all four surfaces. To generate it, set USECLOUD_DS3_SHELL_EVIDENCE to an output directory when running ds3-shell.spec.ts.
- The home-states directory records the existing home-friendly-ux scenarios, including a clean installation, unavailable services, cached registry and expanded technical details.

These captures used Debian Chromium 156.0.8078.79. The official pinned browser download returned HTTP 403. These files are review material. The canonical regression snapshots and their assertions are unchanged. Repeat visual comparisons on the pinned browser after shared theme and application integration. The keyboard test exercises forced colors, reduced motion, enlarged root text and focus restoration. It does not certify screen-reader or device behavior.
