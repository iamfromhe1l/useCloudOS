# Populated Home and application window

Runtime source: af4a16369e24274788439c4cc3d0633cc847e164 (PR #102). The same installed-shortcuts fixture supplies the Files, Backup and Containers manifests and synthetic status data. Each window capture opens the registered Containers link from the preceding Home in the same browser session. App content is the Containers version present on this shell branch.

Chromium captured desktop at 1440×900 and compact at 390×844 in both themes. The pointer is outside interactive controls and the test checks that no tooltip is visible. Keyboard focus evidence is in the sibling window-chrome directory.

To reproduce, build Containers, start Core and run core/frontend/tests/home-composition.spec.ts with USECLOUD_DS3_SHELL_EVIDENCE pointing to an output directory.
