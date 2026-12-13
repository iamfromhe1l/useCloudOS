# DS3 offline inputs (runner contract, acquisition unqualified)

Use an approved unprivileged Linux amd64 Debian 13 runner with a trusted
trixie archive keyring, APT, Python 3.13, dpkg, curl and xz. No guest NIC.
After the pinned tests/ds3-native-once/build.sh, select the explicit profile.
For the first Files gate, omit Restic entirely and use
`bash tests/ds3-offline/stage.sh CANDIDATE PAYLOAD files`.
For Backup, first run the pinned restic-stage.sh and retain its printed binary
SHA-256 independently of the payload. Then use
`bash tests/ds3-offline/stage.sh CANDIDATE PAYLOAD backup RESTIC_SHA256`.
Backup admission checks the binary against this independent digest before
executing its version check (0.20.0). Unknown profiles, absent Backup Restic,
unexpected Files Restic and mismatches are fatal. Container qualification is
separate and has no admission profile in this first Files/Backup gate.
The complete offline inventory and the externally pinned ISO remain mandatory
for either profile; Restic is outside the offline subtree and covered by the
ISO digest as well as its independent binary pin.
Use the pinned 072847be checkout as CANDIDATE. Reject partial output and
retain the final manifest SHA256 independently of the payload. Signed APT
metadata, expiration checks and HTTPS verification must succeed unchanged.
The fixed trixie main snapshot is a test input only. The acquisition returned HTTP 403; no repeat, mirror switch or validation
relaxation is authorized. A complete independently reviewed immutable input
set remains required before dispatch.

The Node archive SHA-256 is the linux-x64.tar.xz entry in the official
[Node v24.24.0 checksums](https://nodejs.org/dist/v24.24.0/SHASUMS256.txt).

Guest handoff for B2:

1. Pin the finished ISO SHA-256 in the trusted orchestrator and check it
   before attachment. Mount read-only, nosuid,nodev,noexec. Before copying,
   installing or running Node, invoke the reviewed validator from the trusted
   guest bootstrap with the runner's independently supplied manifest digest:
   `python3 -I /trusted/runtime.py verify /mnt/usecloud-fixture "$OFFLINE_SHA256"`.
   Abort on any error. Never source the expected digest or validator from
   the unchecked payload. This checks exactly the offline/ subtree, rejecting
   extras, empty directories, links, special files and noncanonical manifests.
   Keep Core, Restic and signed package checks separate. Use fresh empty
   staging directories to avoid merging with unverified files.
2. Copy offline/lists and offline/debs to private writable APT lists and
   archives directories in the guest. Use offline/sources.list as sole source
   with the Debian keyring. Keep the guest dpkg status. Simulate the roots
   from offline/roots with apt-get --no-download --no-install-recommends
   --no-remove -s install, then require the same offline install to succeed.
   Never install every deb indiscriminately. Runner resolution used empty
   status to avoid host dependencies. Guest conflicts or missing packages
   block qualification. Do not refresh indexes, fetch or enable networking.
3. For Containers only, use the installed static busybox to populate /bin
   of a fresh fixture root with sh, sleep and sha256sum links to busybox.
   Import only inside the disposable guest and record image ID for the
   existing volume helper. Keep Docker bridge disabled and no registry.
4. Copy offline/node to a guest executable location and offline/node_modules
   to the isolated test checkout root alongside core/ and scripts/. Set
   USECLOUD_CHROMIUM=/usr/bin/chromium. Invoke the staged Node directly with
   node_modules/@playwright/test/cli.js test -c <absolute config path> from
   core/frontend (use the absolute CLI path). No npx or npm install in guest.
   The browser user needs the ephemeral guest TLS CA in its trusted store.
   Verify browser startup and real login before any lifecycle claim.

Offline-only checks: `python3 -B tests/ds3-offline/test_runtime.py` and
`bash -n tests/ds3-offline/stage.sh`. No root, APT downloads or service calls.
