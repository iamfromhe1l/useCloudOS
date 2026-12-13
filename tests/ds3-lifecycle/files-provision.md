# Files-only image contract (native execution pending)

Include this directory in the reviewed integration checkout at /opt/ds3.
Enable files-guest.service **only in a dedicated, pristine Files guest image**.
It calls the existing guest.sh twice per boot (attestation, then the selected
phase). Do not also enable another lifecycle or preview starter. Leave Core
absent in the base. The service installs the pinned unit and starts it on
each boot after preparing loopback-only configuration. Each invocation of
run.py takes a fresh overlay. Never use a populated base or resume a failed
sequence. The host driver, package checks and time limits are unchanged.

Required offline inputs in addition to the driver README:

* Root-owned /etc/ds3-files.pins (0644), one newline-terminated line with
  four lowercase SHA-256 values separated by spaces: trusted cloud-core
  binary, B1 distDigest of the candidate build, test-public.json keyId and
  the separately retained SHA-256 of evidence/offline.sha256 from stage.sh.
  Bind the base to that exact build before hashing the image. Stage the
  matching CLI and root-owned dist in core/frontend/dist. Use the complete
  signed build.sh payload ISO including cloud-core, service, CLI, evidence
  and verified offline/ from edce206a506c9d38a284c49171f46fc90b81ca65.
  Require a trusted immutable ISO and externally pinned ISO digest for run.py.
  Both boots check that digest before mounting and use the base image verifier
  before any payload copies or Node invocation. Precreate the empty mountpoint
  /mnt/usecloud-fixture. Do not preinstall /usr/local/libexec/ds3/node or
  /opt/ds3/node_modules. Files stages both once and compares them on reboot.
  Keep the test publisher signing key outside both guest inputs.
* A fresh PostgreSQL cluster, peer auth on the default local Unix socket
  only, no root database role or ds3files database. Include PostgreSQL client
  tools, openssl, curl, jq, libnss3-tools, systemd utilities, iproute2,
  util-linux, QEMU fw_cfg support and Python 3.13, diffutils and preprovisioned Chromium with normal sandbox and TLS verification.
* Separate unprivileged ds3-web and ds3-browser accounts with private homes.
  Supply an empty Chromium-compatible NSS DB at /home/ds3-browser/.pki/nssdb,
  a writable test-results location and no write access to checkout code.
  The transient CA is trusted only for this guest. Neither account receives
  the database bootstrap file or CA signing key. No credential logging.
* The driver expects a fresh /run each boot. Keep /var/lib, /etc, /data
  and browser home on the same overlay through reboot. Retain no image,
  browser profile or raw service logs after disposal.

Initial setup follows scripts/backend-install paths and Core's normal
owner bootstrap. Only first boot registers the public test publisher via
HTTPS as the synthetic owner. Both boots require a single trusted matching
publisher, successful logout, then a fresh login by the Files suite.
The offline shell test stubs external effects. It cannot prove TLS, systemd,
browser, database, package installation or actual persistence.

The reviewed base also requires the Debian acl utilities, ACL support on
the guest staging filesystem and existing traversal of the parent directories
by the two dedicated accounts. Only freshly staged Node and node_modules
receive named read ACLs (execute for Node and directories). Group and other
entries are empty. There are no membership changes or parent ACL edits.
Every boot rejects writable, foreign-owned or unexpected runtime entries.
Before service startup, both users must pass effective UID and access checks.
The web user imports Vite and the browser user imports Playwright and checks
the CLI and Chromium versions. Missing access blocks qualification.

The local files-offline.test.sh mode test normally applies real ACLs to its
temporary fixture. In a single-UID sandbox, explicitly pass --acl-dry-run to
check the planned entries and writable-mode refusal only. Neither test
establishes actual guest account access or successful browser launch.

## Exact input pair for the rebased Files gate

The test checkout is based on the reviewed provisioning revision
0fb36bacb68da1f659a8193891fb22773edf414b, independently of both product
checkouts. The original archive build and Restic staging scripts come from
c32f62a3c4bb7777e64544b2900356567d90b46d; no workflow is included here.
Use clean baseline a4854240db8b979a1a954a9f7056feb936ca7aed and candidate
072847be342d65bebc81b8d36fbbc007c6345597. Reconstruct the six signed
archives using the pinned build.sh, then run stage.sh with the explicit
`files` profile (no Restic binary or restic-stage.sh invocation). For the
separate Backup gate, restic-stage.sh remains mandatory and its independently
retained binary SHA-256 and version 0.20.0 are checked by the `backup` profile. Recompute the signed package, Core, dist, offline manifest,
pristine image and ISO digests; never reuse the earlier candidate's hashes
or image. The recorded pair has the same manifest versions. The upgrade gate is
deferred; use the clean-only entry point below after reviewing refreshed pins.

The previously selected Debian dependency snapshot failed acquisition with
HTTP 403. No retry, mirror change, or relaxation of signature, TLS or digest
verification is authorized by this pin update. A reviewed, complete immutable
Debian input set remains required. No native execution is claimed.

## Files clean only (upgrade deferred)

For the current clean-only acceptance use the existing build entry with
`build.sh files-clean CANDIDATE OUT`, then `stage.sh CANDIDATE OUT files`.
The build constructs only the candidate Core and Files 0.6.0 signed archive.
No baseline checkout, baseline archive or Restic is needed. The trusted
guest requires exactly one candidate provenance line and one package checksum,
with no extra package entries. The ISO and signature checks remain mandatory.
Use only `python3 run-files-clean.py files clean BASE.raw BASE_SHA256 PAYLOAD.iso ISO_SHA256`.
The current entry point rejects all other app/lane choices before the
generic driver sees any files or starts QEMU. The guest rejects any Files
identity other than clean before provisioning, and derives verify-clean
only from the matching persistent identity and a distinct boot ID.
The historical generic driver remains available in its reviewed history;
do not execute the deferred update lane.

The pristine clean guest must have PostgreSQL and Core stopped at boot;
disable automatic PostgreSQL/cluster and Core starts in that disposable
image. The Files service no longer requires PostgreSQL at unit start.
It checks the clean identity, trusted ISO/offline inventory and reboot
marker before starting the local PostgreSQL service explicitly; an already
active PostgreSQL (including 17-main) or Core service stops qualification.
The clean ISO must contain no Restic entry, including a dangling symlink.

The earlier exact source pins are intentionally unchanged in this mechanical
entry-point patch. Before a real run, independently review and refresh those
pins for the accepted candidate, reconstruct the payload, retain its trusted
digests, and obtain the immutable Debian guest and verified offline closure,
including ACL utilities. The previous snapshot HTTP 403 remains unresolved;
this change does not authorize network acquisition or another attempt.
