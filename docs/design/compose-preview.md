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
