# @usecloud/app-sdk

Version 0.1.1 implements HostContext v1 (documentation-only distribution revision). Root exports are framework-independent
and do not import React. /react is optional and uses peer React/ReactDOM.

createUseCloudClient(appId).request('/relative/path') always routes browser
requests through `/api/apps/<id>/...`, with same-origin credentials and normalized
ApiError. It rejects absolute/escape URLs. A client ID is identity metadata, not
an authentication secret; Core enforces real authorization.

The element's host property receives applicationId, version, relative route,
granted permissions, resolved theme, stylesheet URLs and capabilities:
navigation.open/setRoute, notifications.push and events.subscribe. Subscriptions
must be disposed on unmount. Events are local Core SSE, not an external message
bus. hasPermission only improves UX; the backend permission gate remains binding.

/react exports registerReactApplication, AppContextProvider, useAppContext,
usePermission, useHostTheme and useHostNavigation. The adapter owns a private
React root, Shadow stylesheet links, lifecycle cleanup and isolated error event.
Its Application component receives portalContainer; wrap @usecloud/ui portals
in PortalProvider. App code owns content, never shell chrome/login/wallpaper.

Custom Elements are not a security sandbox. Only trusted embedded bundles should
receive this host environment. Use version-qualified tags for release updates.
Future contract changes should be additive; mark deprecations and remove only
with a new major host/SDK contract. Do not pass Core React Context across apps.

See examples/hello-app and docs/apps/frontend.md. Build independently and npm pack;
publication is intentionally not performed by repository tooling.

## Optional shared app layout

Apps with a compatible `@usecloud/ui` build may render its opt-in `AppLayout`
inside their existing Application component and PortalProvider. This is
ordinary app React content; it is not an SDK runtime feature or new
HostContext field. The app owns slot content, labels, local navigation and
domain-specific overflow. AppLayout owns the adaptive gap, pane padding,
supporting surface and ordinary bounded scroll regions; do not duplicate
outer slot padding or rely on Core inspecting internal DOM. Core continues to own the outer window and bounded app mount.
Third-party/older apps can continue using their existing layout without
modification. Do not inspect another app's Shadow DOM to coordinate layout.
