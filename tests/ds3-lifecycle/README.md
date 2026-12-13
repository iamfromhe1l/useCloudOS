# Offline guest driver (integration pending)

One invocation per pair: files, backup or containers × clean or update.
Python 3.11+, QEMU TCG and qemu-img on the disposable runner. Run only
after independent review of both input digests. No Actions trigger.

    python3 run.py APP LANE BASE.raw BASE_SHA256 PAYLOAD.iso ISO_SHA256

Supply hashes separately from trusted packaging. The archive-only QCOW2
is **not** a ready base. Each invocation starts a new scratch overlay
on the pinned pristine raw guest. QEMU keeps that disk and fw_cfg identity
across one systemd reboot. The guest checks its boot ID and persistent
initial record before verify-clean or verify-update. Only two ordered
matching serial records with distinct boot IDs and normal QEMU exit count.
The private temporary directory, serial and overlay are discarded together.
Do not upload serial or the browser report. Setup failure must power off
the guest via the provisioning unit's OnFailure policy. Timeout is failure.

## Inputs still required

* Immutable Debian 13 amd64 raw test image, systemd, no NIC, fresh local
  PostgreSQL, Core and dist built at e034af78b2794a59386110fa6b4478e63dd4ae4b,
  production native app units and a fresh registry. Stage /opt/ds3 from
  the reviewed integration tree, including the following source revisions:
  driver da07d47ad14b940f3299c390f176a1d1ab5e1221, Backup
  58b6ff2e034c18b62632958217eecec0434a9b92, Files and Containers
  2b3050e8925d935e246206908fc1cc70aad9824b and Core entrypoint
  a00cf80839acc4d97d513689a60ba745259832db. Include the integration
  changes to this directory in the reviewed image digest.
  Preload locked Node/Playwright, Chromium, jq and the matching usecloud
  CLI at /usr/local/libexec/ds3/usecloud. No runtime dependency downloads.
* A reviewed image provisioning unit must parse opt/ds3 (app:lane:instance:ISO_SHA256),
  verify /dev/vdb before use, mount it at /mnt/usecloud-fixture as read-only
  iso9660,nosuid,nodev,noexec, and create B1's root-owned marker on each boot.
  Provision the synthetic owner, separate ephemeral publisher trust and
  loopback TLS as in B1's scripts/ds3-native/README.md. Keep the database,
  publisher, owner and storage intact on reboot. Provide a private mode 0600
  /run/ds3-owner-password each boot. Follow the attestation order below, then start the guest-only web entrypoint
  with independently pinned Core and dist digests and wait for readiness.
  Invoke bash guest.sh as a root oneshot on **both** boots with a clean
  environment, NODE_EXTRA_CA_CERTS, USECLOUD_CHROMIUM and a writable browser
  output directory for ds3-browser. Do not enable debug or recording.
* Sector-aligned public payload ISO from the reviewed archive build with
  evidence/{sources.txt,signed.sha256,test-public.json} and six signed
  packages from 6fc74ab4b6bb32cf8924cc2b9404c7a6e3a663fd and the candidate.
  No signing key. Install pinned Restic 0.20.0 in the guest and provision
  the initial Backup seed and proof directory per tests/ds3-backup-native.md
  under core/frontend on first boot only. Containers requires guest-only
  Docker without bridge, a preloaded pinned image and its immutable
  USECLOUD_DS3_CONTAINERS_IMAGE_ID on first boot. Never mount a host socket.

## Order on every boot

1. After verifying the payload and provisioning the marker, start Core.
   Only for Backup, provision the synthetic directory first and add a
   disposable guest-only cloud-core.service drop-in with the following lines.
   Set CLOUD_CORE_SHARED_ROOT explicitly in the actual Core launch settings
   to /var/lib/ds3-backup-fixture/INSTANCE_ID/shared using the actual ID.
   Never source the private Core environment into the browser or driver.

       [Service]
       ExecStartPost=/bin/bash /opt/ds3/tests/ds3-lifecycle/backup-binding.sh

2. Before the non-root web service starts, run the root oneshot
   `bash /opt/ds3/tests/ds3-lifecycle/guest.sh --attest` with the trusted
   USECLOUD_DS3_CORE_SHA256 from the independent build. The CLI checks the
   running executable and pins its process identity. Both oneshots require
   that same digest. Fresh /run is required after reboot. Stale proof fails.
3. Start the web service as described in scripts/ds3-native/README.md.
   After its ready line, run guest.sh without arguments once. Require both
   Playwright success and the same Core invocation through phase completion.
   Backup requires existing browser-user access, including after Core takes
   ownership of shared storage. DS3_BACKUP_BLOCKED_SEED_ACCESS is terminal.
   No group, filesystem permission or procfs adjustments are permitted.

First qualify files clean (0.6.0) through verify-clean, then files update
(0.4.0 to 0.6.0) through verify-update on a separate overlay. This needs
neither Docker nor Restic running. The signed payload still contains all
six archives. Backup 0.15.0 to 0.16.0 and Containers 0.2.0 to 0.3.0 remain
separate gates. No guest image, dependencies or provisioning are built here.
