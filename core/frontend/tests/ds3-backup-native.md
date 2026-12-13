# Backup guest wiring (not an archive job)

Use two independent disposable Debian 13/systemd guests with no external NIC,
one per clean/update sequence. Start the exact Core from e034af78b2794a59386110fa6b4478e63dd4ae4b,
a fresh database, an empty app registry and fresh shared storage. The guest
fixture must seed only the synthetic shared file `upgrade-file.txt` with
the 20 UTF-8 bytes `Upgrade file fixture` (no newline), stage verified
Restic 0.20.0 at /usr/local/bin/restic, provision the ephemeral test publisher
and owner, and expose B1's loopback proxy and exact /api/files-acceptance-instance
marker. No development auth, external port forwarding or session injection.

Inside the guest, use a separate browser user with the locked Playwright
dependencies, local Chromium and read-only access to the signed public payload.
Set USECLOUD_DS3_PAYLOAD to the payload root (packages/backup-0.16.0.usecloud,
evidence/test-public.json and evidence/signed.sha256). For update include
packages/backup-0.15.0.usecloud from 6fc74ab4b6bb32cf8924cc2b9404c7a6e3a663fd.
Supply USECLOUD_CHROMIUM for a system browser. With prefix USECLOUD_DS3_BACKUP_
set PHASE (clean or update), ORIGIN (HTTP(S) 127.0.0.1), INSTANCE_ID, PASSWORD
(private synthetic input), PUBLISHER_KEY (public key ID), NEXT_SHA256 and,
for update, BASE_SHA256. Use independent expected hashes from the build.
Do not enable debug logging, traces or recordings.

From core/frontend run `npx --no-install playwright test -c playwright.ds3-backup.config.ts`.
Clean installs 0.16.0. Update first installs 0.15.0. Both use Store login,
create a plan, take a snapshot and compare downloaded bytes. Update then
uses Store to upgrade and compares plan, history, grants and the same snapshot
bytes. Scheduled backup and disaster recovery are outside this check.
The archive-only guest lacks the running services and browser prerequisites.

Both initial phases require a confirmed empty registry after normal Store login.
The shared owner helper logs out and clears cookies even on failure.

## Restart verification

In the disposable guest only, provision a private persistent directory
`/var/lib/ds3-backup-fixture/<INSTANCE_ID>` before starting. Its `shared`
directory must be the actual shared root used by Backup. The fixture user
needs write access only to the synthetic seed file there and a separate
private `proof` directory outside shared storage. Do not change app grants.
Use a dedicated regular file without links. After a successful snapshot
the test checks the seed bytes, changes them to `Changed file fixture` and
checks the download against the original bytes before and after update.

Only after a successful clean or update phase, reboot the **same** guest
normally with its disk intact. Do not reseed, copy proof across guests or
replace the instance marker. Repeat the command with PHASE=verify-clean or
verify-update and the same other inputs. A service restart alone must fail.
The exclusive proof file contains the previous kernel boot ID and a digest
binding the instance, lane, publisher, package hashes, plan, history and
snapshot ID. Verification requires a changed boot ID, checks the running
signed candidate and grants, then downloads the same snapshot again without
installing, changing the seed, creating a plan or taking another snapshot.
Keep proof local and discard it with the guest.

## Required guest binding and completion

Before either phase, the trusted guest provisioner must supply regular,
root-owned, non-group/non-world-writable files under /run. The existing
usecloud-ds3-acceptance-instance must match the HTTPS marker. The additional
ds3-backup-binding line must contain exactly the instance ID, live cloud-core
systemd InvocationID and effective CLOUD_CORE_SHARED_ROOT separated by spaces.
Generate it inside the trusted test unit at each Core start from the actual
launch settings, never from browser input. Do not expose the unit environment.
The test also checks both active services and the ReadOnlyPaths that Core
generated for Backup. Missing evidence stops the test before mutation.

Core owns the shared directory (root:usecloud-storage, 02770). A browser user
without existing traversal and fixture-only file access cannot run this phase.
Do not grant group membership or relax directory permissions. Provisioning this
boundary remains a native prerequisite. Only after successful owner logout
and cookie cleanup may the initial phase write its exclusive proof. Require
successful Playwright exit and one passed test before recording INITIAL or
rebooting. Never resume a failed lane.
