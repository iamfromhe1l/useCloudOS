# Files — second consumer checkpoint, nonmodal desktop details

Prior [checkpoint](../ds3-files-pre-contract/README.md) preserved for history.
The approved reference composition requires the list to remain available
while details are shown. The previous desktop modal is replaced by a
responsive read-only side panel. The existing compact dialog retains
focus containment, and explicit Close/Escape returns to the invoking item.
Changing the viewport preserves the selected object and focus. The panel
follows ordinary file selection after being opened, and a removed/filtered
item is not silently reopened when it reappears. No new metadata source or
data operation, no destructive dialog change. File details contain only
existing name, path, kind, size and modified time.

The actual work-area width (in root rem) selects wide versus narrow
presentation. On wide layouts the list and bounded tonal panel occupy
separate columns with no dimmed overlay; Tab is ordinary, not trapped.
Toolbar separates bounded search from existing commands, Upload remains
the primary action, a single list surface holds thin dividers and a soft
selected row. Synthetic fixtures include eight ordinary files/folders.

These captures use the existing app web component fixture and **old**
theme contract (Moss seed). They do not claim final DS3 palette, actual
Core window or original-reference approval.

- [Desktop list](desktop-dark-loaded-selection.png)
- [Desktop side-by-side details](desktop-dark-details.png)
- [Compact list](compact-light-loaded-selection.png)
- [Compact modal details](compact-light-details.png)
- [Compact 200% text details](compact-light-details-at-200-percent.png)

Scoped browser verification: 10/10 on compact/light and desktop/dark
including list/grid, navigation, sort, real keyboard details from both
menus; final 4/4 focused workspace/details regressions after improving
the fixture and focus across responsive transitions. Axe checks are
unchanged. 12/12 targeted units, typecheck/build and changed-file lint passed. All browser requests are
synthetic; no real storage or privilege, metadata, service or API changes.
Final integration and reference alignment remain outstanding.
