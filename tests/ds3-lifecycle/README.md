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
  d9898ee199ecba6e8a3853b85bff620832f33f3e (includes 2b3050e) with B1 web
  entrypoint 63fe60903dc8b1e41cfaf0bd8dbdf8b28181bcc6 and this driver.
  Preload locked Node/Playwright, Chromium, jq and the matching usecloud
  CLI at /usr/local/libexec/ds3/usecloud. No runtime dependency downloads.
* A reviewed image provisioning unit must parse opt/ds3 (app:lane:instance:ISO_SHA256),
  verify /dev/vdb before use, mount it at /mnt/usecloud-fixture as read-only
  iso9660,nosuid,nodev,noexec, and create B1's root-owned marker on each boot.
  Provision the synthetic owner, separate ephemeral publisher trust and
  loopback TLS as in B1's scripts/ds3-native/README.md. Keep the database,
  publisher, owner and storage intact on reboot. Provide a private mode 0600
  /run/ds3-owner-password each boot. Start the guest-only web entrypoint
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
