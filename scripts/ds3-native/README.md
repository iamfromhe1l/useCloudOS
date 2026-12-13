# Offline DS3 guest Store

Run only inside the designated disposable Debian 13 QEMU/KVM guest with no
network adapter, forwarding or shared host services. Preload dependencies.
Use loopback only (for Containers, start this before Docker creates a bridge
or provision the offline daemon without a default bridge). The harness owns
isolation, a fresh local PostgreSQL database and the synthetic owner.

1. Build from a clean checkout of 072847be342d65bebc81b8d36fbbc007c6345597.
   Stage the binary and infra/systemd/cloud-core.service using the guest
   install paths in scripts/backend-install. Set USECLOUD_DS3_CORE_SHA256
   from the trusted build binary before transfer. Before first start provision
   /etc/cloud-core/cloud-core.env privately with local database and owner
   bootstrap inputs, CLOUD_CORE_ADDR=127.0.0.1:8080 and
   CLOUD_CORE_ORIGIN=https://127.0.0.1:8443. Keep secure cookies, production
   authentication and signature checks. No /etc/usecloud/dev.env. In the
   guest run systemctl daemon-reload and systemctl start cloud-core.service.
   The deb staging fixture's private unit root cannot host native app units.
2. From the trusted build root capture the frontend digest with
   `node --input-type=module -e "import {distDigest} from './scripts/ds3-native/core-web.mjs'; console.log(distDigest('core/frontend/dist'))"`
   using this test helper alongside the pinned build. Supply that independent
   value as USECLOUD_DS3_DIST_SHA256. Stage dist read-only. Set
   USECLOUD_DS3_INSTANCE_ID to the same disposable ID as the root-owned,
   guest-runner-readable /run/usecloud-ds3-acceptance-instance marker.
3. Provision guest-only TLS for IP SAN 127.0.0.1 in /run/usecloud-ds3-web/
   (cert.pem and private key.pem readable by the serving account). Trust its
   disposable CA in Chromium and Node including Playwright via NODE_EXTRA_CA_CERTS.
   Keep TLS verification enabled. From core/frontend as a dedicated non-root
   guest user with no owner or publisher credentials, run
   `node ../../scripts/ds3-native/core-web.mjs` in the foreground. Wait for
   the ready line before running the browser. Any startup failure is fatal.
4. Follow core/frontend/tests/ds3-native.md with the HTTPS origin above,
   matching per-app instance ID and independently verified signed artifacts.
   The harness must provision publisher trust, restart Core between phases,
   rerun readiness checks and dispose of the guest after testing.

Offline contract test: `node --test scripts/ds3-native/core-web.test.mjs`.
It opens no sockets and does not establish guest runtime readiness.

## Mandatory guest service proof

After step 2 and before each web start, the already trusted guest orchestrator
runs `node scripts/ds3-native/core-web.mjs --attest-core` from a trusted,
root-owned checkout with the instance ID and independently supplied Core
digest. This root-only command exits before importing Vite or opening a port.
It checks systemd MainPID and InvocationID, process start ticks, executable
device/inode and SHA-256 against the installed binary and trusted digest.
It exclusively creates /run/usecloud-ds3-core-proof. Use umask 022 so the
web account can read the proof. Never grant it access to root process binaries
via procfs or elevated capabilities.

Before an intentional Core restart, stop the preview and have the orchestrator
retire its old proof. Repeat attestation and start a fresh non-root preview.
A stale proof, unreadable process metadata, systemd query failure or blocked
procfs access stops qualification. Do not relax guest policy. Each web request
rechecks the service identity and installed inode before forwarding.
