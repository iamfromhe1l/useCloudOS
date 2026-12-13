# Application window

Core owns static icon/title and a real required-label Close IconButton. Close
returns Home. The real Maximize/Restore control changes bounded window geometry without remounting the app. Do not show fake minimize controls or make title clickable.
Apps own content and internal domain navigation, not a second outer window.

Titlebar uses equal leading/trailing tracks so title text is centered on the
window, regardless of action count. At constrained text-relative widths the
full title occupies its own centered row and identity plate/actions keep their
target sizes below it. Adjacent window icon plate radius derives from the
effective window radius minus the actual 8px inset (including 1px border):
28−8=20px floating, 20−8=12px compact/maximized. At enlarged text the inset
scales; when rearranged into the second row the horizontal inset relation stays.

Normal window width ≤110rem (1760px at nominal text size), available workspace height. Effective inline insets enforce the cap and interpolate smoothly to safe-area edges on maximize/restore, without transforming the live app. Geometry derives from
--system-bar-height, --dock-height, --dock-bottom, --workspace-inline,
--workspace-top-gap and --workspace-bottom-gap. Wallpaper margin remains visible.
In normal mode the bottom edge precedes Dock; maximize extends to the bottom safe area and hides the Dock until restore. Internal content owns scrolling.

Compact stays inset below SystemBar, above labelled bottom navigation, with the 20px inner-window radius.
Files propagates bounded height through AppHost/custom root to pin its footer
without scrolling user content under shell controls.
