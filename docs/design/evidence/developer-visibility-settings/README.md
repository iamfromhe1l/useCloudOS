# Settings developer visibility · UC-104

Base: `f38231c7ddd6d6b6867f84c9b657b6c42ebb21f9` (main after #89–91).
Local Cloud Debian 13 x64, Chromium 156.0.8078.79, fixed clock, synthetic
HTTP responses. Entry: Home → Settings in the Dock → Device info.

The existing Device info disclosure is replaced by the canonical Settings row
and switch. The preference defaults off, keeping hostname and OS visible.
Turning it on reveals the same architecture and kernel values already read by
the existing query. The existing browser-local preference storage convention
is reused without a new service, provider, account preference model or API.
It persists through revisiting the section and reload; blocked browser storage
allows only in-memory changes. It is not a permission or a platform-wide
developer mode. About build information, stale/not-available feedback, refresh,
trust warnings, and every other Settings section are unchanged.

| Profile          | Off (light)                            | On, keyboard focus (light)            | Off (dark)                            | On, keyboard focus (dark)            |
| ---------------- | -------------------------------------- | ------------------------------------- | ------------------------------------- | ------------------------------------ |
| Compact 390×844  | [PNG](compact-light-developer-off.png) | [PNG](compact-light-developer-on.png) | [PNG](compact-dark-developer-off.png) | [PNG](compact-dark-developer-on.png) |
| Desktop 1440×900 | [PNG](desktop-light-developer-off.png) | [PNG](desktop-light-developer-on.png) | [PNG](desktop-dark-developer-off.png) | [PNG](desktop-dark-developer-on.png) |

All eight actual screenshots reviewed: compact uses the existing wrapped
Settings row, desktop aligns the switch on the right. The mode and explanatory
text are visible, the focus ring is distinct, and the existing technical values
are readable above the Dock. No canonical screenshot or threshold is changed.

The existing functional spec covers both themes, keyboard navigation and
unavailable, refreshing, paused, cached and recovered device states. The new
scenario additionally starts from the Home Dock, enters Device info, reaches
the switch with Tab, toggles using Space, verifies focus, goes to About and
back, reloads with on and off values, and checks the axe serious/critical gate.
No real system calls or changes; no native screen-reader or physical device
validation. The existing Settings visual-shell CI remains unchanged.
