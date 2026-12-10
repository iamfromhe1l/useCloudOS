# Storage overview browser evidence

Actual Chromium captures from Settings → Storage on the feature branch based on `2237946abcd0286d9057ed81406da613386f00e5`. All API responses are synthetic HTTP fixtures, not readings from actual disks. The browser tests assert read-only GET, keyboard actions, geometry and scoped axe (no serious or critical violations). No real storage operations were performed.

Desktop: 1440 × 900; compact: 390 × 844.

| State       | Desktop light                        | Desktop dark                        | Compact light                        | Compact dark                        |
| ----------- | ------------------------------------ | ----------------------------------- | ------------------------------------ | ----------------------------------- |
| loading     | [PNG](loading-desktop-light.png)     | [PNG](loading-desktop-dark.png)     | [PNG](loading-compact-light.png)     | [PNG](loading-compact-dark.png)     |
| ready       | [PNG](ready-desktop-light.png)       | [PNG](ready-desktop-dark.png)       | [PNG](ready-compact-light.png)       | [PNG](ready-compact-dark.png)       |
| refreshing  | [PNG](refreshing-desktop-light.png)  | [PNG](refreshing-desktop-dark.png)  | [PNG](refreshing-compact-light.png)  | [PNG](refreshing-compact-dark.png)  |
| stale       | [PNG](stale-desktop-light.png)       | [PNG](stale-desktop-dark.png)       | [PNG](stale-compact-light.png)       | [PNG](stale-compact-dark.png)       |
| recovered   | [PNG](recovered-desktop-light.png)   | [PNG](recovered-desktop-dark.png)   | [PNG](recovered-compact-light.png)   | [PNG](recovered-compact-dark.png)   |
| empty       | [PNG](empty-desktop-light.png)       | [PNG](empty-desktop-dark.png)       | [PNG](empty-compact-light.png)       | [PNG](empty-compact-dark.png)       |
| unavailable | [PNG](unavailable-desktop-light.png) | [PNG](unavailable-desktop-dark.png) | [PNG](unavailable-compact-light.png) | [PNG](unavailable-compact-dark.png) |

See [scope and limitations](../../storage-overview.md).

## Visual review

The baseline Settings Storage placeholder was captured before implementation. The
28 implementation captures were reviewed in both themes and viewport sizes: the
individual readings and labels fit in compact and desktop views; the stale
warning remains above the cached readings, and the compact stale state uses the
existing Settings scrolling region for the remaining content. Loading and
unavailable never show invented capacity; empty and failure are distinct.
