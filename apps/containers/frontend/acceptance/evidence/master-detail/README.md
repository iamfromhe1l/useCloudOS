# Containers · inventory and selected service

[Desktop, dark](desktop-dark-details.png) · [Desktop, light](desktop-light-details.png) · [Compact, dark](compact-dark-details.png)

Core route /apps/containers, selected synthetic service container-123. App implementation dd680b489708a76addf9ad24da073039acac3255, shell 82bb34cbc4a2e6a31bd24ed4c9505b39bbc982da, accepted foundation a2323cb0cd216310b09039c47aa33b89f6a4353a. Chromium 156.0.8078.79; moss seed; desktop 1440×900 and compact 390×844. Each layout covers inventory, details, stats and a search without matches. Six synthetic container records are served by the fixture. No real container or operation was involved.

At an app width of 880 CSS pixels the selected route keeps a searchable inventory alongside the details. The compact view uses the same selected route with a Back control. CPU, memory, network, block I/O and published ports use existing queries and fields. Back/Forward, selection, keyboard tabs, search reset and focus restoration are exercised in the acceptance suite. Screenshots are for review and preserve historical baselines.
