# Installing and managing OCI apps

OCI apps are packaged container applications provided through the useCloudOS
application catalog. Store is where you discover packages; **Settings → Apps**
is where you see and manage installed applications, including those that are
not in the catalog.

## Install from Store

1. Open **Store** from your desktop or Dock. Search by name, description or
   author; **All apps** shows the catalog and **Installed** filters it.
2. Open an application's details and choose **Install**.
3. Review the version, runtime, publisher trust and requested permissions.
   Proceed only if you trust the publisher and understand the access requested.
4. Confirm and allow the registry to refresh. An installed card may show
   **Manage application** instead of **Open**.

An administrator must approve installation, updates, service lifecycle actions,
permission changes and removal. Ordinary users have read-only access to app
management information; controls may still be visible, but Core enforces
authorization on actions.

A valid signature alone does not mean a publisher is locally trusted.
A verified publisher is trusted by this platform; a signed but unknown publisher,
an unsigned package or a revoked publisher is not equivalent to a verified one.
Do not attempt to work around trust or permission requirements.

## Understand the status

Store and Settings report the installed runtime's observable status. Registration
is not proof that a service started successfully.

| Status      | What it tells you                                                                                                                                                                   |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `installed` | The package is registered; this alone does not establish that its service is running.                                                                                               |
| `running`   | The runtime reports the service running; this does not guarantee application-level health.                                                                                          |
| `stopped`   | The service is not running. An administrator may use Start if appropriate.                                                                                                          |
| `failed`    | The runtime is unavailable, unhealthy, or the service could not start; a publisher trust problem can also cause this state. Read the diagnostic and publisher status before acting. |

For a failed or headless OCI app, choose **Manage application** to open
Settings → Apps. A headless app runs without an embedded application interface;
there is no **Open** link for it. A failed app also has no Open action in these
views. For an app with an available interface, Open launches it.

## Update and manage

In Settings → Apps, review the status, version, trust and application details.
Administrators can use **Start**, **Stop**, or **Restart** as appropriate.
Use **Check available updates in Store** or return to Store. If a different
catalog version is available, choose **Update** and review the target version,
publisher trust and changed permissions before confirming. If the package or
installed state changes during review, review it again. Check the reported
outcome and installed version; do not treat a pending or unknown outcome as
success. If administrator recovery is required, contact the administrator.

## Remove an app

In Settings → Apps, select **Uninstall**, review the removal dialog and choose
**Confirm removal**. By default, application data is kept separately from the
service and package. Leave the permanent data-deletion checkbox unchecked
unless you intentionally want to delete application data. Shared storage is
not removed by uninstall.

## Current limitations

Store displays the available catalog, not an unrestricted OCI image registry.
Use packages intended for useCloudOS. A package can be rejected because of
platform compatibility, publisher trust or other validation requirements.
An installed service may fail even after registration; a diagnostic is not
a guarantee of a specific root cause. No application-data usage measurement is
currently shown in Settings.

See the [Store design contract](../design/store.md) for the UI behavior and
[OCI Store evidence](../design/evidence/oci-store/README.md) for fixture-based
visual evidence and its limitations.
