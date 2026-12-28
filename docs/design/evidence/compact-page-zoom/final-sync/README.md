# Compact reflow on the integration base

Synthetic Core routes in Chromium 156.0.8078.79. The native Appearance → Page zoom setting was 200% in a fresh 390×844 profile. Measured 195×422 CSS pixels and DPR 2. No CSS font override in these captures.

- **main** · `9fdb1ea8421001ec75e944d872b5f3fcd0cd36bc` before this PR.
- **before** · `a6c910db3dd4c99527c51c15af7fdf1ebfbf2616` after integrating main, before the Storage adjustment.
- **after** · `d7626b47d8f618d6fce5f5ff4c874e81f86fab3c` with the one-line change.

| Surface        | Dark                                                                                               | Light                                                                                                 |
| -------------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Home           | [Main](main-dark-home.png) → [After](after-dark-home.png)                                          | [Main](main-light-home.png) → [After](after-light-home.png)                                           |
| Control Center | [Main](main-dark-center.png) → [After](after-dark-center.png)                                      | [Main](main-light-center.png) → [After](after-light-center.png)                                       |
| Wallpaper      | [Main](main-dark-settings.png) → [After](after-dark-settings.png)                                  | [Main](main-light-settings.png) → [After](after-light-settings.png)                                   |
| Storage        | [Main](main-dark-storage.png) → [Shell](before-dark-storage.png) → [After](after-dark-storage.png) | [Main](main-light-storage.png) → [Shell](before-light-storage.png) → [After](after-light-storage.png) |

The shell removes document overflow (320 → 195) and Control Center overflow (31 → 0). The Storage title remained 46.76 pixels wide across both initial states. Below 320 CSS pixels the heading now occupies the whole flex row (153 pixels) and Refresh follows it. The title fits on one line in both themes.

Native zoom keyboard checks followed Applications → Escape → Control Center → Settings → Home, including focus return and axe serious/critical checks. The separate repository tests cover 195 CSS pixels and enlarged root text. No visual thresholds or canonical snapshots were updated.

At ordinary page zoom, [22 pairs](ordinary.sha256) matched byte for byte against main. Home, Control Center and wallpaper were checked at 320, 390 and 1440 pixels in both themes. Storage was checked at 390 and 1440 pixels in both themes. Each hash applies to both PNGs in its pair.
