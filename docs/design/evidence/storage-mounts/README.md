# Storage mount diagnostics

Chromium screenshots of Home → Settings → Storage with synthetic GET responses.
Source `f5e9c6a0a25af1cca06d83047ebf4a1f73099762`. The subsequent paused-read
test adjustment and synchronization with #149 did not change the UI or this
capture scenario. No physical storage or write access was tested.

| State                            | Desktop 1440 × 900                                                                    | Compact 390 × 844                                                                     |
| -------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Different mounts, data read-only | [Dark](mount-different-desktop-dark.png) · [Light](mount-different-desktop-light.png) | [Dark](mount-different-compact-dark.png) · [Light](mount-different-compact-light.png) |
| Failed refresh, estimate paused  | [Dark](mount-stale-desktop-dark.png) · [Light](mount-stale-desktop-light.png)         | [Dark](mount-stale-compact-dark.png) · [Light](mount-stale-compact-light.png)         |
| Same mount after retry           | [Dark](mount-same-desktop-dark.png) · [Light](mount-same-desktop-light.png)           | [Dark](mount-same-compact-dark.png) · [Light](mount-same-compact-light.png)           |
| Developer mode                   | [Dark](mount-developer-desktop-dark.png) · [Light](mount-developer-desktop-light.png) | [Dark](mount-developer-compact-dark.png) · [Light](mount-developer-compact-light.png) |

The same test checks a 10 GB estimate on a read-only mount, unknown mode,
missing fields, missing data location, focus, overflow and axe. The two 32 GB
results on the shared mount are alternatives for the same proposed transfer.
They cannot be combined.

From core/frontend with shared packages built and Chromium available:

```sh
USECLOUD_STORAGE_EVIDENCE=/tmp/storage-mounts npm run visual:test -- tests/storage-overview.spec.ts --grep 'Storage mount diagnostics' --project=desktop --project=compact
```
