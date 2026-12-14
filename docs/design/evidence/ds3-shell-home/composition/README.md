# Home composition review

Code revision 37d1c04b1a8120b093ca0af31b1b7560cab0e626, before shared theme integration. All eight PNGs are actual Core Home captures with synthetic API data. The populated cases load the existing Files, Backup and Containers manifests; clean cases contain only system applications. Desktop uses 1440×900, compact uses 390×844, both use the moss seed.

- [Desktop populated](desktop-dark-populated.png) · [Desktop clean](desktop-dark-clean.png)
- [Compact populated](compact-light-populated.png) · [Compact clean](compact-light-clean.png)

The original local wallpapers have overlapping static SVG paths and gradients. The new composition groups launchers on the left, separates server status from storage, and uses the confirmed /data capacity as its focus. CPU and memory remain in the existing resources disclosure. On compact the sections stack and the storage graphic moves beside its label.

Run home-composition.spec.ts with USECLOUD_DS3_SHELL_EVIDENCE to reproduce. The browser used was Debian Chromium 156.0.8078.79. The navigation and home-states directories are historical captures. Final comparison with the approved original, owner visual sign-off and integrated foundation review are pending.
