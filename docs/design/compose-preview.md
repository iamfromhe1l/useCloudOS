# Containers · local Compose preview

The Compose Importer milestone begins with a **read-only, local preview**, not
installation. It lives inside the independently built Containers application
rather than duplicating Store or extending the Core runtime.

Open **Containers → Compose preview**. This dedicated internal view uses
the existing window, surface, typography, semantic colors and Back navigation.
It remains reachable if the container list is unavailable. Desktop places the
editor and result side by side; compact stacks them and focuses the result
after an explicit preview action.

## Acceptance criteria

- Paste a single Compose YAML document or choose a local YAML file. The source
  stays in ephemeral view state; editing clears the previous preview, Clear
  resets it, and leaving the view discards it.
- Preview displays declared services, image references, ports, volume entries
  and top-level named volume declarations. Short scalar declarations and
  selected long-form fields are displayed as text, never interpreted.
- Unsupported fields produce scoped warnings (field names, not their values).
  Absent or genuinely empty declarations display None/Not declared; omitted
  data displays Not previewed, and partial data is explicitly marked.
  Empty input, invalid YAML, wrong document shape, unreadable file and size
  limits receive ordinary empty/error states. No misleading installation or
  validation result is shown.
- The input is limited to 64 KiB of UTF-8 text; at most 40 services, 32 entries
  per service list or named-volume declaration, and 512 characters per scalar
  are previewed. Oversized lists are omitted with a warning.
- No Compose process, shell execution, image retrieval, container creation,
  permission changes, mounts, secret import, variable substitution, alias
  expansion, external includes or API mutations are part of this feature.
  The preview is not a full Compose validator or an approval to deploy.
- Local preview remains independent of OCI installation and the Engine state.
  The app backend and Core contracts are unchanged.

See [browser evidence and review rounds](evidence/compose-preview/README.md)
for the desktop/compact light/dark matrix and test provenance.

## Static import plan

The preview now also constructs a typed, static plan from the same bounded
YAML AST. The original declared values remain available for comparison.
No second YAML parser, Compose engine or backend API is involved.

The plan accepts a deliberately limited subset:

- Literal service names and literal image references with explicit tags or
  SHA-256 digests. This is a shape check, not registry verification.
- Fixed published/target port pairs in the range 1–65535, with TCP (default)
  or UDP. Short form and the corresponding long-form fields are equivalent.
  Port ranges, host IP bindings, dynamic ports, and other options are excluded.
- Named volumes declared with empty options. Short and long form mounts must
  refer to a declared name and a simple absolute container target, with
  read-only or read/write access. Bind mounts, anonymous volumes, external
  declarations, and extra options are outside the subset.
- Case-only identifier collisions are excluded conservatively. A repeated
  published port of the same protocol excludes all recognized mappings using
  that port. Repeated container mount targets exclude all recognized mounts
  using that target within the service. Missing or excluded volume references
  are never silently replaced.

The result lists normalized declarations alongside field-specific exclusions.
Any exclusion makes the plan incomplete. The status "Subset checks passed"
means only that every provided declaration matches this limited subset. It
does not establish actual host port availability, image accessibility,
existing resources, startup ordering, runtime compatibility, permissions or
readiness to deploy. Unsupported fields (including environment,
secrets, build and execution options) are ignored, with no value expansion
or lookup. No plan is applied or transmitted.

Existing source limits, file loading, editing/reset, keyboard focus and
read-only behavior still apply. The existing Compose frontend CI runs the
synthetic journey for the added ready/incomplete states.

See [static plan browser evidence](evidence/compose-static-plan/README.md).

## Compare recently viewed published ports

Open a container's **Ports**, return to the inventory, then use **Compose
preview** with a prepared sample. The local comparison can use only successful
list and detail responses still inside the app's freshness window (currently
five seconds). The list alone has no bindings. If the readings expire while
you edit or view the plan, the comparison no longer shows those names.
Leaving preview clears the draft. Keep your original YAML separately.

This optional comparison requires the existing docker.read permission. It
observes the in-memory query cache without requesting anything. Unopened
details, identity or state mismatches, pending refreshes, invalidated reads,
offline state and errors cannot establish a match. A container absent from
the current list is excluded, even when older details remain cached.

Only fixed host port and protocol pairs retained by the static plan are
compared. A zero host port cannot identify a published binding. TCP and UDP
are distinct. The response omits the host address, so an observed match is
only a possible conflict. No result establishes that a port is free or that
deployment is possible. No socket, network probe or Engine call is involved.

From apps/containers/frontend after building the app, run
`playwright test -c acceptance/playwright.ports.config.ts`. The synthetic
Core fixture fixes the browser clock for the current comparison, then tests
expiry or withdrawal of read access. Set USECLOUD_PORT_EVIDENCE to an absolute
directory to capture the [four profiles](../../apps/containers/review/port-check).

## Local service dependencies

In **Containers → Compose preview**, paste this example and choose **Preview**.

```yaml
services:
  gallery:
    image: example/gallery:1
    depends_on: [worker, database]
  worker:
    image: example/worker:1
    depends_on: [database]
  database:
    image: example/db:1
```

The static plan shows database, worker, then gallery. Each row lists only
direct dependencies. This is one possible order, with source order used
to break ties. It cannot predict actual startup or readiness. A plan
without any dependency declarations has no order panel.

Only short lists of 1–32 literal service names are supported. Use plain
or quoted text with exact case. Mapping syntax (including conditions),
aliases, interpolation, repeated entries, missing services, ambiguous
names, self-references and cycles cannot produce a partial order.
Any other exclusion from the static plan also hides all edges and the
order. The existing parser rejects duplicate YAML keys. Editing the
source removes the prior result immediately.

[Chromium evidence and local checks](../../apps/containers/review/dependencies/README.md)

## Immich v3.4.2 installation preflight

Open Containers → Compose preview. With the editor empty choose **Review
Immich v3.4.2** to compare a server architecture and database location
against the bundled profile. No digest match is claimed in this mode.
Clear resets the comparison. [Desktop dark example](evidence/compose-preview/built-in-desktop-dark.png).

To compare a file instead, select the unmodified
[pinned Linux amd64 candidate](../../core/backend/internal/apppackage/testdata/immich-v3.4.2/candidate.yaml)
or the [release Compose file](https://github.com/immich-app/immich/releases/download/v3.4.2/docker-compose.yml).
Choose Preview. The release file retains the standard Compose report below
the requirements. The pinned declaration is a group plan, so it has no
Compose import controls. See the [release evidence](../architecture/immich-release-preview.md).

The existing editor limits apply. Browser SHA-256 compares the decoded UTF-8
text with the two reviewed fingerprints. A match selects guidance only.
A changed plan cannot produce this report. Without Web Crypto the ordinary
Compose preview remains available, but release matching is unavailable.
No API, Engine, host inspection, file lookup, environment expansion or
credential input is required. Editing, clearing or replacing the input
discards the report and the manual choices. Stale digest results are ignored.
When the comparison completes, focus moves to the report only if Preview
still has focus. The keyboard regression delays the real browser digest,
tabs to Clear and checks focus again after the report renders.

The group result uses the existing ComposePreview contract. Its bundled
[display profile](../../apps/containers/frontend/src/features/compose-preview/profiles/immich-v3.4.2.json)
lists services in planned start order with each private container target.
The apppackage release test compares the profile's plan against both
fingerprints, release metadata, GroupPlan.Start and DataPlan.Target.
Only the checked-in profile supplies the explanatory text. The browser
has no placement grants or host paths from the registry. It cannot verify
physical separation or enforce retention. Stops and failed starts must
preserve volumes, and changing their owner or location requires review.

The manual comparison covers unknown architecture, incompatible platforms,
an amd64 match with CPU and memory still unverified, overlapping storage,
network database storage and a separate local volume. All combinations
remain blocked. The report retains private network, isolated root origin,
per-service volume ownership and app-scoped credential gaps. No choice
authorizes a mount or records a target. No installation or Open action exists.

The browser cases in compose-preview.spec.ts run against the checked-in
candidate. With IMMICH_COMPOSE_ASSET pointing at the original release YAML
they additionally exercise the upstream file and the general static report.
The browser uses a synthetic Containers list. The preflight checks that no
Containers API request or write occurs after entering preview.

[Desktop dark overview](evidence/compose-preview/preflight-desktop-dark.png)
and [remaining requirements](evidence/compose-preview/requirements-desktop-dark.png).
