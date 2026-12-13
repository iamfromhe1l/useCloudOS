# Backup guest wiring (not an archive job)

Use two independent disposable Debian 13/systemd guests with no external NIC,
one per phase. Start the exact Core from e034af78b2794a59386110fa6b4478e63dd4ae4b,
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
bytes. A restart, scheduled backup and disaster recovery are outside this check.
The archive-only guest lacks the running services and browser prerequisites.

Both phases require a confirmed empty registry after normal Store login.
The shared owner helper logs out and clears cookies even on failure.
