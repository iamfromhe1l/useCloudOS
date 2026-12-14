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

## List and detail hierarchy

The detail header shows the container name and its reported state once. The
Overview groups Activity (created, last started, restarts) before collapsed
Technical details (full image reference and container ID). Wide layouts also
show resource usage and published ports. Long names and
technical values wrap without requiring horizontal scrolling. The existing
Overview, Stats, Ports and Logs tabs retain arrow/Home/End keyboard navigation
within the app's Shadow DOM, including right-to-left arrow directions. Lifecycle, menu and Back actions are unchanged.

An empty reported list is distinct from no matches for the current search and
filter. Reset all clears the search, filter and sort and restores search focus.
Cached empty or no-match results after a failed refresh are explicitly qualified
as the last loaded list, not current state.

[Historical pre-DS3 browser evidence](../../docs/design/evidence/containers-friendly-hierarchy/README.md)
is retained separately from the [DS3 evidence](../../docs/design/evidence/containers-75-ds3/README.md).
No live Docker operations are used.
