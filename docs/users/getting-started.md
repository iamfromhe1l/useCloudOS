# Getting started with useCloudOS

useCloudOS is a modular personal cloud: Core supplies the desktop, Settings,
accounts, application registry, Store and gateway. Containers, Files and Backup
are separate applications, not prerequisites for the desktop.

## Choose the supported evaluation path

The repository currently documents a source-based development installation on
a **Debian 13 guest in Lima on macOS**, not a finished end-user Debian installer.
Use this path for a private evaluation. Do not use the development stack as an
internet-facing server.
For offline packaging checks only, see [Core Debian bundle rehearsal](core-beta-rehearsal.md).

| Requirement  | Current documented path                                                                                                                                            |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Host         | Intel or Apple Silicon Mac, macOS 13+ (13.5+ recommended), native Homebrew and Lima                                                                                |
| Guest        | Debian 13, systemd, native `amd64` on Intel or `arm64` on Apple Silicon                                                                                            |
| Resources    | Development VM configuration: 4 vCPUs, 8 GiB RAM, sparse 64 GiB primary disk and separate 32 GiB data disk; these are configuration values, not certified minimums |
| Host tools   | Git, Make and Node.js 22.22.2+ or 24.15+ on a supported even release line (24 recommended), with npm                                                               |
| Connectivity | Access to documented source, dependency and guest-image providers during preparation                                                                               |

The guest provisioning installs its own Go toolchain and Docker Engine. The
development PostgreSQL service uses Docker, even when the optional Containers
application is not installed. The platform remains independent of that app.

Intel Debian/Lima runtime and modular installation were demonstrated historically.
Both architecture configurations exist and prior static/cross checks covered
amd64/arm64; the project context does not claim an Apple Silicon runtime
qualification. A bare-metal Debian installer, signed Core release channel,
production ingress and full release qualification are not established by this
guide. Do not substitute an arbitrary third-party installer or a development
package for those missing release deliverables.

See [Lima requirements](../development/lima.md#requirements),
[frontend requirements](../development/frontend.md#requirements-and-installation)
and the [historical validation record](../ai/usecloudos-project-context.md#current-validation-baseline).

## Start a clean modular evaluation

Follow the repository's [local development instructions](../../README.md#local-development).
With the prerequisites installed and the repository checked out, the documented
development entry point can be started with the following commands:

```bash
make vm-start
make frontend-install
AUTH=required APPS=none make dev
```

These are for the development host only. The scripts provision a Debian guest,
prepare its database, build and start Core as a service, and run the host
frontend. `AUTH=required` requires an owner login; `APPS=none` skips optional
app preinstallation. This option does not uninstall existing applications or
erase their data. It is **not a read-only mode**: the workflow still prepares
the database, rebuilds and reinstalls Core, and restarts its service. Use it
only in a development evaluation environment, not as an inspection command
against an existing deployment. To observe a clean registry, use a fresh
evaluation environment, not a reset of an existing installation. Keep the
terminal running while using the development frontend.

Open <http://127.0.0.1:5173> on that same host. The frontend proxies to Core
through the documented local VM port forward. The development server requires
port 5173 to be available and fails if that port is occupied. This localhost path is for
private evaluation; production requires separately reviewed HTTPS, secure
cookies, database and host configuration.

## First sign-in

On a new database, Core creates the initial administrator account named
`owner` using the configured bootstrap password. There is no default password
or browser-based account-creation wizard in this path. The development
bootstrap creates a private owner credential; the administrator obtains it
locally using the documented procedure in [Authentication](../security/auth.md).
Never share it in a screenshot, issue, chat or source-control commit.

1. Open the local frontend. On the sign-in screen, enter `owner` in **Username**
   and the administrator's private credential in **Password**.
2. Select **Sign in**. The desktop should appear.
3. Open **Settings** to inspect the available platform sections and **Store** to
   see the configured catalog. Only install packages you intend to use and whose
   publisher and requested permissions you have reviewed.

The bootstrap does not overwrite or reset existing users. If reusing an
evaluation database, use the existing owner's credential rather than assuming
the bootstrap file is current. For a failed sign-in, follow the troubleshooting
guidance below; do not weaken authentication.

## Choose your first apps

On a fresh evaluation with a successfully loaded empty application registry,
**Your apps** on Home says **No installed apps yet. Explore the Store**. This
is expected: the desktop, Settings and Store are already supplied by Core.
If apps are still loading or Home says it could not refresh your apps, wait
or use **Retry apps** before treating the registry as empty.

Start with what you actually want to do. These are optional modules, not
a required family bundle:

| Your goal                                   | Consider                                      | What to expect                                                                                                                               |
| ------------------------------------------- | --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Keep household documents in shared storage  | [Files](../../apps/files/README.md)           | Browse and preview files; saving documents requires existing write access. Standard users have read-only access.                             |
| Protect selected household files or folders | [Backup](../../apps/backup/README.md)         | An administrator configures a backup plan and repository. An installed app alone does not mean a backup exists or a restore has been tested. |
| Manage existing home-server containers      | [Containers](../../apps/containers/README.md) | Optional container-management interface; not required for Files, Backup or the desktop.                                                      |

For a family that primarily wants shared documents, consider Files first and
Backup when you are ready to configure and verify protection. For a home
server whose main purpose is managing containers, consider Containers instead
or alongside those modules if you need them. It is also fine to keep Core
without any optional apps. This is a set of choices, not a dependency or
availability guarantee.

### Find a suitable package

1. On Home, select **Explore the Store** or open **Store**. Search for the
   application you chose by name. The catalog reflects the packages configured
   for this environment, not every possible app.
2. Open its details. Check what the application does, its version, publisher
   information and requested access. Requested access describes the package,
   not your current grants. A missing package or unavailable catalog is not
   an instruction to install an unreviewed alternative.
3. If the package is available and appropriate, an administrator can review
   its supported installation path. If you are not the administrator, ask them
   to do this. Do not treat an app suggestion as consent to install or grant
   access. See [Installing and managing OCI apps](oci-apps.md) for the
   supported catalog workflow; the app READMEs above describe their distinct
   development packages and prerequisites.
4. Once the administrator has installed an app, return to Home and look for
   its launcher if it has a desktop interface. In Settings → Apps, check its
   actual installed version and reported state. An installed entry does not
   by itself establish that the service is working.

### Set up one app at a time

1. In **Store**, open **Setup profiles**. With an empty registry and an
   available catalog, you can also choose **Plan my setup**. Select **Family**
   or **Home Server** and include only the apps you want. All switches start
   off. Changing profiles clears your choices.
2. Choose **Review plan**. The plan checks the local catalog and installed
   apps separately. If a check fails, refresh that list. A newer catalog
   version still needs review. **Do later** moves to another pending app
   without removing your choice.
3. Open **Review … in Store**. Review the package and requested permissions.
   Only an administrator can confirm an installation or update. Use **Back
   to setup plan** to see progress from the registry. Installed apps may
   still require configuration or access.

You can leave via **All applications**. Choices last only while Store stays
open. Choosing a profile never installs, removes or grants anything. The
[Storybook illustration](../design/profile-preview.md) uses example data.

For a prepared private evaluation of the family workflow, see the
[household pilot guide (Russian)](household-pilot.md). It is a separate
evaluation guide, not a bundled installation or proof that protection is
already configured.

## Verification checklist

- [ ] The development frontend opens on the local host and requires sign-in.
- [ ] The owner can sign in and see the desktop, Settings and Store.
- [ ] Core health reports success via the documented read-only health check:
      `curl http://127.0.0.1:8080/api/v1/health` from the development host.
- [ ] On a new registry, optional apps are absent until installed; on a reused
      registry, the existing apps are preserved.
- [ ] Store only shows the configured catalog; an empty catalog is not proof of
      a broken Core installation.
- [ ] If installing an optional app later, check the installed version and
      observable runtime state in Settings → Apps, and verify that the app opens
      if it has a UI. Follow [Installing and managing OCI apps](oci-apps.md) for
      the supported OCI app workflow.

A successful health endpoint is a Core availability check, not proof that
every app or the underlying OS is healthy.

## Understand update ownership

- **Core and shell:** the platform itself. This development workflow builds
  from source; do not assume there is a released Core updater or public
  distribution channel.
- **Applications:** independently packaged and registered. Store and
  Settings → Apps expose application management; changes to an app are not an
  upgrade of Core or Debian. Review version and trust before updating.
- **Debian system:** the guest's operating system, kernel and system packages.
  OS maintenance is separate from the application catalog. Follow the
  administrator's supported OS maintenance policy, not a Store app update.

This guide deliberately does not prescribe Core or OS update mechanics.
For the implementation boundary, see [platform architecture](../architecture/README.md).

## Troubleshooting

| Symptom                                | What to check                                                                                                                                                                                                                          |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| VM cannot start                        | Confirm native architecture, Lima prerequisites and available disk space. Use the non-destructive status checks in the [Lima guide](../development/lima.md#daily-work).                                                                |
| Frontend not reachable                 | Verify the development process is still running, port 5173 is available to Vite, and the browser is on the same host. For a backend problem, use the local health check above and the [backend guide](../development/backend.md).      |
| Sign-in fails                          | Confirm that the owner exists and the correct private credential is being used. Bootstrap does not reset existing users; repeated failures can trigger a temporary login limit. Contact the administrator rather than disabling login. |
| Store shows no apps                    | Confirm the catalog has been configured; clean Core does not include every optional app or an unrestricted registry.                                                                                                                   |
| App cannot start or fails verification | Read its status and publisher details in Settings → Apps. Consult the [OCI user guide](oci-apps.md) and the administrator; do not bypass trust or permission checks.                                                                   |

## Uninstall and preserve data

Removing an app from Settings → Apps is distinct from removing Core or the
Debian guest. Application data is retained by default; shared storage is not
removed by app uninstall. Review the removal confirmation and keep permanent
data deletion unselected if you intend to preserve data.

Backing up only the source checkout or installed binaries is not a data backup.
Core's PostgreSQL registry and credentials, application-owned persistent data,
and any separately configured shared storage must be considered together.
For the Lima environment, platform data is persisted on the separate `/data`
disk. Docker images, containers (including their writable layers), and Docker
volumes stored under the default Docker data directory on the primary VM disk
do not survive removal of that VM. Data separately stored on the retained
`/data` disk is distinct from those Docker-managed files; verify the actual
storage location and backup coverage before retiring any environment. A
retained data disk is not a substitute for a tested backup.
See [platform data](../architecture/data.md) and
[Lima filesystems](../development/lima.md#filesystems-and-data-disks).

No general Debian/Core uninstall or migration tool is documented here. Before
retiring an evaluation environment, have the administrator confirm backup and
restore requirements, including data outside the platform's managed paths.
Do not delete any disk or credentials simply to start again.

## Release readiness boundary

This guide consolidates the current documented development onboarding flow;
it is not a production deployment certification. Before an end-user Debian
release, the project still needs a maintained installation/upgrade/uninstall
package or procedure, published and verifiable release artifacts, a supported
deployment configuration, credential recovery, backup/restore qualification
and fresh-install runtime checks on both target architectures. See
[security foundation](../security/README.md) and
[security boundaries](../architecture/security.md).

The commands and UI labels above were cross-checked against repository sources.
No new installation, guest startup, privileged command, credential creation or
physical-device validation was performed for this documentation change.
