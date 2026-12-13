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
