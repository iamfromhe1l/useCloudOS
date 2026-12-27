# Containers application

Optional native useCloudOS application, not Core functionality.

Frontend: independent React/Vite/Tailwind module registering the manifest's
version-qualified Custom Element. It imports only public SDK/UI/theme packages,
uses Shadow styles and owns list/details/stats/logs/lifecycle content.

The list screen offers client-side discovery over the full container set:
search by name or image (case-insensitive), a state filter (All / Running /
Stopped / Other), and sort (Default / Name / Status) with deterministic
tie-breaks. Conditions combine, show a visible count, and reset together.
Discovery conditions travel in the route query, so browser history and returning
from details or Compose preview restore the search, filter and sort. Returning
from details restores focus to the activated row when it is still visible,
otherwise to search. Empty, no-match,
loading and background-refresh-error states are distinct; a failed refresh keeps
the last loaded list visible behind an inline banner.

Backend: independent Linux Go module producing containers-service. Moby talks to
Docker Engine through /var/run/docker.sock. Unix HTTP service endpoints:
/health, /docker/info, /containers, /containers/<id>, /stats, /logs and POST
/start, /stop, /restart. Browser paths add `/api/apps/containers` through Core.

```bash
make app-containers-build
make app-containers-test
make app-containers-pack
```

Install the package from Core Store/catalog or sideload. Settings Apps manages
the separate systemd service and uninstall, preserving data by default.
Docker metrics/errors/log limits and provider/handler tests are retained.

Direct Docker group access is privileged and explicitly documented in
docs/apps/security.md; it is not a general-purpose root grant for other apps.

## Preview a Compose declaration locally

In Containers, select **Compose preview**, paste YAML or choose a local
`.yaml` / `.yml` file, and select **Preview**. The view lists declared services,
image references, ports and volumes and warns about unsupported fields.
Clear or leave the view to discard the input. Do not paste secrets.

This is a read-only preview, not full Compose validation, installation or
execution. No declaration is sent to the application backend or saved.
See the [preview contract](../../docs/design/compose-preview.md) for supported
fields, bounds and test evidence.

## Review a returned log sample

Choose **Logs** from the container menu or open its details and switch between
**Stats** and **Logs**. The log view identifies the requested container and the
local time of the last successful read. Stats has its own refresh cycle.
The existing request asks for the last 200 lines. The service limits returned
output to 1 MiB. A truncation notice follows the service flag. An absent notice
does not establish a complete history.

**Filter returned lines** matches plain text without case sensitivity on this
device. Counts refer to text lines, which can differ from Docker records.
**Copy shown lines** writes just the displayed result to the system clipboard
after an explicit action. Treat it as sensitive, especially on devices with
clipboard sync enabled. No filter or log is saved to the route or local storage.
Switching tabs clears the filter.

A temporary refresh failure labels the earlier reading and prevents copying it
with the button. A denied or missing resource clears the reading. Use **Refresh
logs** or **Retry** to read again. Neither action changes the container.

The [synthetic browser captures](review/log-review) use the built app in Core.
Set USECLOUD_LOG_EVIDENCE to an output directory when running the Containers
acceptance Playwright configuration with logs.pw.ts. The checks use synthetic
HTTP responses and a test clipboard. They require no Docker Engine.
