# Manifest v1

Canonical format is YAML: `apiVersion: usecloud.io/v1`, `kind: App`.
See `apps/containers/manifest/manifest.yaml` and `examples/hello-app/manifest.yaml`.

Metadata requires a unique lowercase slug, human name, SemVer and author.
IDs are at most 63 characters; home/settings/store/core are reserved. Platform
compatibility declares minVersion, optional maxVersion and hostVersion=1.

Runtime is native/container/external. Frontend is a web-component entry,
version-qualified custom element and stylesheet list, or an external URL.
Native backend declares executable, `<id>.sock` and explicit method/path
permission routes. Wildcards are trailing `/*`; undeclared paths/methods deny.
Navigation supplies one identity/icon/color role and desktop/dock eligibility.

Use `@usecloud/manifest` types and `parseManifest`/`validateManifest`; JSON Schema
is exported at `@usecloud/manifest/schema`. Core additionally checks platform
compatibility, package contents and safe install paths authoritatively.

Unknown fields, duplicate YAML keys, unknown/duplicate permissions, unsafe paths
and unsupported API versions are errors. Do not add arbitrary Docker options or
raw privileged access to this contract. Additive schema changes need explicit
compatibility documentation and both Go/TypeScript validation tests.

## Single-container options

For `runtime.type: container`, supply `image` and an integer `internalPort`
from 1 to 65535. This declares an internal port only. Optional `command`
accepts up to 32 strings. Core limits each argument to 4096 bytes and rejects
NUL. Omit `config` for the [legacy lifecycle](architecture.md#single-container-lifecycle).

Adding even one setting requires a lowercase named image reference ending in
`@sha256:` and 64 lowercase hex digits, at most 512 characters total. No tag,
URL scheme or registry port. Neither `network.lan` nor `network.internet`
is valid with this profile. The [example fragment](../architecture/oci-installation-boundary.md#restricted-single-container-profile-synthetic-acceptance-only)
uses an illustrative digest.

Supply one or both keys in the closed, nonempty `runtime.config` object.

- `dataTarget` selects exactly one container path from `/data`, `/config`,
  `/app/data` or `/var/lib/app`. Declare `storage.app-data` for an explicit
  target. Core chooses the source. Without a live grant there is no app-data
  bind. An image-declared volume must match the granted target exactly or
  configured creation fails, including recreation after revocation.
- `env` accepts one to three public literal assignments. Use only the values
  below. There is no interpolation, host environment lookup or env-file input.
  Values are visible in package, registry and Engine metadata. Never include
  secrets or echo assignments in UI or logs.

| Key | Allowed values |
| --- | --- |
| `LANG` | `C`, `C.UTF-8`, `en_US.UTF-8` |
| `LOG_LEVEL` | `error`, `warn`, `info` |
| `TZ` | `UTC`, `Etc/UTC` |

Check the [schema](../../packages/manifest/schema/app-v1.json) and
[shared validation cases](../../packages/manifest/testdata/oci-config.json).
Group declarations are outside Manifest v1.
