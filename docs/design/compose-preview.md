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
readiness to deploy. Unsupported fields (including depends_on, environment,
secrets, build and execution options) are ignored, with no value expansion
or lookup. No plan is applied or transmitted.

Existing source limits, file loading, editing/reset, keyboard focus and
read-only behavior still apply. The existing Compose frontend CI runs the
synthetic journey for the added ready/incomplete states.

See [static plan browser evidence](evidence/compose-static-plan/README.md).
