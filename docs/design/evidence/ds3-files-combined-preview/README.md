# DS3 Files — provisional combined AppWindow preview

This is actual Chromium evidence, not an approved visual baseline. The Files
consumer code is commit `0778c27751990dfd8bc61d1108972910991d694d`, including
the accepted foundation integration
`a2323cb0cd216310b09039c47aa33b89f6a4353a`. The shell candidate
`38cc8c755deecc59e5a97f3252f47f87295994a2` was combined in a detached test
worktree at `835a73239bbaabc25f9b2c767274fb7f86e314ab` only; its unaccepted
history is not included in the Files feature branch.

Core, Files and shared UI were built locally for the preview. The browser
entered the actual built Files application in Core AppWindow using local
synthetic fixtures, Moss seed, and fictional document/folder names in existing
Shared storage. No live files, accounts, installations or data operations were
used. The captures show selection and existing read-only metadata details.

| Theme | Desktop (1440×900) | Compact (390×844) |
| --- | --- | --- |
| Light | [List](light-desktop-selected-list.png), [Details](light-desktop-entry-details.png) | [List](light-compact-selected-list.png), [Details](light-compact-entry-details.png) |
| Dark | [List](dark-desktop-selected-list.png), [Details](dark-desktop-entry-details.png) | [List](dark-compact-selected-list.png), [Details](dark-compact-entry-details.png) |

Scoped verification: 5/5 unit tests, 4/4 standalone Files browser tests,
2/2 accepted-foundation host scenarios (after adjusting the test to recognize
compact modal accessibility semantics), and 4/4 combined AppWindow browser
scenarios with zero serious/critical axe findings. Shared UI, Files, and
Core builds and changed-file lint passed. Desktop details coexist with the
list without dimming it; compact details retain modal semantics. File-type
glyphs use existing Material Symbols and paired semantic tonal roles.

Visual refinement follows the approved RFC and reported direct reference
observations; personal pixel review of the source reference was not run.
Final visual acceptance, accepted shell integration, second seed,
integrated text scaling/reflow, forced colors, reduced motion and final CI
remain pending. No package version change or runtime/package installation
qualification is implied.
