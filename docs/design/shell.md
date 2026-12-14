# Personal cloud shell · 3.0

Wallpaper → desktop or application workspace → SystemBar/Dock → utility/popover
→ modal confirmation. Apps never draw the bar, wallpaper or Dock.

SystemBar floats just inside the viewport safe edges, using the shared shell radius. Left: overview launcher and static active-app
identity. Right: grouped real CPU/RAM module, installed-app state, minute clock
and Control Center trigger. CPU/RAM opens a lazy, bounded resource popover sharing
the existing query. No fabricated network/power/media state.

Dock uses the same registry-derived AppIcon as desktop/window chrome.
Active destination has a thin primary accent edge, transparent tile background and elongated indicator; the border is reserved in both states so selection causes no layout shift. System high-contrast colors keep the selected edge distinct from focus;
running services have a dot independently of the active route. Hover lifts 3px,
press scales subtly; reduced motion removes both. Radix Toolbar provides
arrow/Home/End navigation, Tooltip names and aria-current identify destinations.
Compact turns into labelled bottom navigation. In normal mode it never covers content; the Dock is temporarily hidden in maximized windows and reappears on restore.
An explicit Application actions button and right-click share a lazy Radix menu
anchored to the Dock. Open, Close view and installed-app management are real;
Close never implies stopping a backend service. Management opens Settings Apps
directly. Keyboard End reaches this final action, not the last app destination.

Control Center is a bounded upper-right Dialog / compact bottom sheet.
Device status, working Theme/Settings actions, real application/storage status
and notifications have distinct tonal hierarchy. Unsupported network/backup
pseudo-controls are removed, not disguised as disabled working features.
During a running or paused read, Control Center labels retained device,
application, system-storage and notification values as last known; it does
not present a prior success as current. A completed failed read remains
unavailable with Retry; a completed successful retry restores the confirmed
summary. The application count is not a health check. The household command
search and Home attention continue to use confirmed observations and existing
role gates. Developer mode only changes presentation in Device information.

Wallpaper remains static and locally persisted as an IndexedDB Blob, normalized
once. Wallpaper-derived seed generation and all existing validation/caching/
object-URL cleanup are preserved. See [color](color.md) and [windows](windows.md).

Dock uses the shell radius and derives its inner tile radius from the actual 4px padding plus 1px border. The Home launcher retains a compact visual plate but its link target is at least 44px.
