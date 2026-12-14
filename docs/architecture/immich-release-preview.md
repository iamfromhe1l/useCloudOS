# Immich v3.4.2 · linux/amd64 · offline preview

**Blocked for installation and Open.** This review covers a fresh installation
of the CPU variant only. It does not cover migration, upgrades, GPU variants
or other architectures. No public package, installed record or launch URL exists.

## Evidence and reproduction

[Official release](https://github.com/immich-app/immich/releases/tag/v3.4.2)
and [tag](https://api.github.com/repos/immich-app/immich/git/ref/tags/v3.4.2)
resolve to commit `b6b4b80df113656bfa4872cab31c7319e89438a9`.
The [source lock](../../core/backend/internal/apppackage/testdata/immich-v3.4.2/source.json)
records the release asset hashes and registry indexes. The
[group candidate](../../core/backend/internal/apppackage/testdata/immich-v3.4.2/candidate.yaml)
uses the four **platform manifest** digests. These are different from index
digests. Adjacent JSON files preserve the exact public registry responses,
without image configurations or layers. Keep the bytes unchanged.

From `core/backend` with Go 1.27 and dependencies already cached:

```sh
GOPROXY=off go test -v -count=1 -run '^TestImmichReleasePreview$' ./internal/apppackage
```

For the full source comparison, place the unmodified release
[Compose](https://github.com/immich-app/immich/releases/download/v3.4.2/docker-compose.yml)
and [example.env](https://github.com/immich-app/immich/releases/download/v3.4.2/example.env)
in an isolated directory. Never supply a live .env. Run the same command with
`-args -immich-assets=/absolute/path/to/directory` appended. Only this mode
checks the two external files. It hashes both before parsing Compose as data.
No external commands or Compose interpolation run inside the test.

The existing test signer covers candidate.yaml as manifest.yaml and source.json
as source.txt. Canonical content SHA-256 is
`5da47030f8d6f818459758824c21f9fa5ca8dd3c9abe1ad6a354c8b366e33149`.
Ephemeral test signatures and archive bytes vary. The upstream project has
not signed this packaging. Production Inspect must reject it. The distribution, Core HTTP and
[LAN eligibility](group-local-https.md) tests use this same reviewed release.
Each test packs it independently with a temporary test key. A different
digest, publisher or source fails review even when the ZIP is well formed.

From the existing Containers app, open [Compose preview](../design/compose-preview.md)
and choose **Review Immich v3.4.2** with the editor empty. This compares manual
choices with bundled requirements. It requires no file, server query or
registry lookup. A file comparison is a separate path in the same report.

For the in-process regression checks run the following from core/backend.

```sh
GOPROXY=off go test -race -count=1 ./internal/manifest/groupcandidate ./internal/appmanager ./internal/apppackage
```

The Core HTTP test checks ordinary OCI inspection and catalog visibility,
group rejection through upload and catalog install/update, and zero side
effects before injecting a test row. Manager actions then exercise partial
failure, reverse stop, restart, stale observations, registry state and events
for all four services. The [ownership](group-data-ownership.md) and HTTPS
checks use temporary data or in-memory observations. Only the local
requirements comparison ships in the UI. The tests do not exercise an
installed application, live publisher database, network or Engine.

Registry checks on 2026-12-14 used only GET manifests at
`/v2/<repository>/manifests/<tag-or-digest>` on ghcr.io and registry-1.docker.io.
Hash the raw index bytes, select the sole linux/amd64 descriptor and verify
the corresponding manifest's length and SHA-256. The two Immich indexes carry
matching source, version and revision annotations. These annotations do not
establish publisher trust or prove the images boot.

| Service | Upstream selection | Observation |
| --- | --- | --- |
| immich-server | ghcr.io/immich-app/immich-server:v3.4.2 | Override the floating Compose default and example major tag. |
| immich-machine-learning | ghcr.io/immich-app/immich-machine-learning:v3.4.2 | Same revision, CPU build, model revision v2. |
| database | ghcr.io/immich-app/postgres:14-vectorchord0.4.3-pgvectors0.2.0 | Tag matched the Compose index. Keep the pin. |
| redis | docker.io/valkey/valkey:9 | The live tag resolved to `sha256:1789cb9924bde095461d6d1f4543deefa5929aaff7808a86f4b8f0f275a60b91`. Use the release index `sha256:418652cfb58ef879d4978c33553735d7147016032d5aefaa14c828e611eb9dfd`. |

## Required bindings and diagnostics

1. **Host unverified.** [Release requirements](https://github.com/immich-app/immich/blob/v3.4.2/docs/docs/install/requirements.md)
   specify at least two cores and 6 GB RAM for this profile. ML requires
   x86-64-v2 or newer. Confirm adequate storage, local image availability
   and database memory (at least 2 GB if limited) before attempting a start.
2. **Unbound storage.** UPLOAD_LOCATION targets server /data. DB_DATA_LOCATION
   targets /var/lib/postgresql/data on separate local ownership-capable
   storage, never a network share. Require distinct non-overlapping roots
   and a separate replaceable model-cache at /cache. PostgreSQL needs 128mb
   shared memory and POSTGRES_INITDB_ARGS=--data-checksums. The declaration
   records only persistentData. It cannot specify these bindings, retention
   classes or shared memory. Do not inherit the host /etc/localtime mount.
3. **Missing secret and environment contract.** Pin IMMICH_VERSION=v3.4.2.
   Map DB_USERNAME, DB_DATABASE_NAME and DB_PASSWORD to POSTGRES_USER,
   POSTGRES_DB and POSTGRES_PASSWORD respectively. Supply the same credential
   only to the server and database via an approved secret mechanism. Never
   use the example password or distribute a shared .env to ML. Set
   MACHINE_LEARNING_MODEL_REVISION=v2 for ML. Model provisioning remains
   unresolved. [Release variables](https://github.com/immich-app/immich/blob/v3.4.2/docs/docs/install/environment-variables.md).
4. **Missing private service discovery.** The server depends on database
   (DB_HOSTNAME=database, DB_PORT=5432) and Valkey (REDIS_HOSTNAME=redis,
   REDIS_PORT=6379). The [ML endpoint](https://github.com/immich-app/immich/blob/v3.4.2/server/src/dtos/config.dto.ts#L662)
   uses immich-machine-learning:3003. ML is not a declared server dependency.
   The foundation conservatively serializes database → ML → redis → server,
   stopping in reverse. This can gate startup on ML. Decide degraded-mode
   behavior before deploying. No service network or host port was created.
5. **Readiness unverified.** [Server probe](https://github.com/immich-app/immich/blob/v3.4.2/server/bin/immich-healthcheck)
   expects pong from /api/server/ping on 2283. [ML probe](https://github.com/immich-app/immich/blob/v3.4.2/machine-learning/scripts/healthcheck.py)
   expects HTTP 200 from /ping on 3003. Valkey expects PONG. Compose enables
   the database image probe. The [base-image source](https://github.com/immich-app/base-images/blob/6a3dbad0916de9b4ae8264129ddf09595a963048/postgres/healthcheck.sh)
   checks readiness and checksum failures, but its exact correspondence to
   the pinned DB image is unverified. Missing observations block transition.
   Compose's always-restart behavior is not implemented by the planner.
6. **No launch authority.** Proposed shape only: `https://<private-immich-host>/`.
   Require a separate trusted local origin, isolated host-only cookies,
   explicit user navigation, Immich's own sign-in, and guarded first-admin
   enrollment. No automatic publication, family grants, SSO or shell tokens.
   [Upstream proxy requirements](https://github.com/immich-app/immich/blob/v3.4.2/docs/docs/administration/reverse-proxy.md)
   require root routing. Review discovery, WebSockets and upload limits before
   enabling Open. Do not copy Compose's host port mapping.

## Decisions before an installable module

- Approve the packager and review process for pinned upstream updates and revocation.
- Verify enforcement of the [private LAN plan](group-local-https.md), service-specific secret delivery, volume ownership,
  rollback and ML provisioning policy before group admission.
- The product model allows explicit local HTTPS. Validate local naming, certificate trust, enrollment and readiness authority before Open.
- Assign independent evidence for an authorized original revision (On server)
  and a recoverable copy with consistent database state (Backed up).
  Both remain unknown here. Runtime health proves neither.
