# DS3 offline inputs (runner contract, acquisition unqualified)

Use an approved unprivileged Linux amd64 Debian 13 runner with a trusted
trixie archive keyring, APT, Python 3.13, dpkg, curl and xz. No guest NIC.
After c32f62a3c4bb7777e64544b2900356567d90b46d build.sh and restic-stage.sh,
run `bash tests/ds3-offline/stage.sh CANDIDATE PAYLOAD` once on the runner.
Use the original e034af78 checkout as CANDIDATE. Reject partial output and
retain the final manifest SHA256 independently of the payload. Signed APT
metadata, expiration checks and HTTPS verification must succeed unchanged.
The fixed trixie main snapshot is a test input only. Availability and
compatibility with the pinned QCOW2 require confirmation before dispatch.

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
