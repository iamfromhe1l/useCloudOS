# AppHost recovery

If an embedded interface fails to open, use **Retry** in its window or
**Return Home**. Retry rechecks the current session and installed applications
before reopening the interface. A failed registry read leaves installation
unknown. A confirmed missing app can be checked again without installing it.

A failed asset request can fetch a fresh entry from the existing versioned
gateway. After an SDK render error the failed element is removed and host
event subscriptions are closed. A successful registration can mount a new
instance without executing its module again. If a different release tries
to reuse an element name, save work and reload the page. The browser cannot
unregister a Custom Element. A timed-out module import cannot be cancelled
by the browser and may still finish. AppHost discards late mount results.

The existing connection gate handles account or role changes. The shell
does not probe, restart, install, grant access or infer service health.
A running app's own API errors and service-specific recovery stay with
that app. This is UI recovery, not a sandbox for untrusted JavaScript.

## Evidence

Chromium with synthetic HTTP fixtures on the application route, using
`core/frontend/tests/app-host-recovery.spec.ts`. Retry has keyboard focus
after an HTTP 503. Tests cover keyboard operation, axe serious/critical
findings in the window, denial during retry, missing and replaced packages,
role change, duplicate activation, render failure, and a successful remount.
The retry flow checks for non-GET requests. Existing `app-host.spec.ts`
and selected `mobile-shell.spec.ts` cases exercise the shell, Shadow DOM,
account transitions and reconnect.

[Desktop dark](desktop-dark.png) · [Desktop light](desktop-light.png) ·
[Compact dark](compact-dark.png) · [Compact light](compact-light.png)

[Paired review, checking, denial, recovery and 200% captures](review/README.md)
