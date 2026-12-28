# Storage placement · Chromium review

Settings → Storage → View devices. Synthetic HTTP observations, desktop
1440×900 and compact 390×844. The 200% captures enlarge root text, with the
comparison scrolled into view. No visual baseline changes.

1. Before, device rows exposed individual direct mounts. Comparing a partition
   with its parent required reading the entire device list.
2. The first comparison grouped system and data, with a neutral hardware caveat.
   Narrow layouts at 200% split the directory label from its path.
3. The final pass groups each path with its label and distinguishes separate
   mounts from separate hardware. Enter refreshes the observation. A failed
   refresh withdraws the comparison while retaining dated device history.
   A second reading replaces the prior mapping. Loss of access removes both.

| Profile       | Before                                               | After                                        | Shared parent                                      | Refresh failed                             | 200% text                                   |
| ------------- | ---------------------------------------------------- | -------------------------------------------- | -------------------------------------------------- | ------------------------------------------ | ------------------------------------------- |
| desktop-dark  | [Before](before/inventory-devices-desktop-dark.png)  | [After](inventory-devices-desktop-dark.png)  | [Partitions](inventory-siblings-desktop-dark.png)  | [Stale](inventory-stale-desktop-dark.png)  | [Text](placement-text200-desktop-dark.png)  |
| desktop-light | [Before](before/inventory-devices-desktop-light.png) | [After](inventory-devices-desktop-light.png) | [Partitions](inventory-siblings-desktop-light.png) | [Stale](inventory-stale-desktop-light.png) | [Text](placement-text200-desktop-light.png) |
| compact-dark  | [Before](before/inventory-devices-compact-dark.png)  | [After](inventory-devices-compact-dark.png)  | [Partitions](inventory-siblings-compact-dark.png)  | [Stale](inventory-stale-compact-dark.png)  | [Text](placement-text200-compact-dark.png)  |
| compact-light | [Before](before/inventory-devices-compact-light.png) | [After](inventory-devices-compact-light.png) | [Partitions](inventory-siblings-compact-light.png) | [Stale](inventory-stale-compact-light.png) | [Text](placement-text200-compact-light.png) |
