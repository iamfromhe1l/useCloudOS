# Family native smoke — UC-108 / UC-113

This opt-in artifact closes the _native user-entry-point_ gap left by #100
(Family domain, native-process / PostgreSQL contracts) and #114 (synthetic
multi-context browser journey). It uses real authenticated browser contexts
and the installed Files web component, not the fixture server, mocks,
intercepted routes, direct private storage access or backdoor authorization.

Source baseline: `09996221e8077597a4932fab14f1d5760a3ae0c8`.
This is not a native install, package upgrade, PostgreSQL restart, backup,
production readiness or physical-device test.

## Operator prerequisites

- Authorized permanent **Debian 13 amd64 QA VM**, no household/production
  data. Use its existing trusted HTTPS loopback ingress; do not change TLS,
  Core configuration, permissions or network exposure to satisfy the test.
  The script rejects non-loopback origins and does not disable TLS checks.
  The existing, independently provisioned QA ingress must already expose the
  ordinary Files acceptance instance marker contract
  (GET /api/files-acceptance-instance, exact plain-text instance ID,
  see apps/files/RELEASE-CHECKLIST.md), bound to the verified live QA Core.
  The operator must obtain the instance ID from that trusted provisioning,
  not merely copy an unverified endpoint response. If this binding does not
  already exist on permanent QA, stop before entering credentials. Do not
  add a mock marker, modify HTTPS or change proxy/host configuration for this
  smoke.
- Running real `cloud-core.service` and `usecloud-app-files.service`;
  exact Core source above, Files 0.7.0 verified under the disposable QA
  publisher, initialized dedicated Family root. Confirm signed package
  provenance against the QA kit before execution. A version and verified
  registry entry alone do not independently authenticate source bytes.
- Existing exact-source checkout plus locked Playwright dependencies and
  Chromium. Run as a normal local QA operator, not root.
- Use ordinary Settings account creation to create two **fresh** synthetic
  ordinary users, `qa-family-<runId>-a` and `qa-family-<runId>-b`, neither
  already enrolled. Never rename existing accounts for this test. Their
  credentials must be unique to the QA guest. Their folders and incoming
  grants must initially be empty; no other active sessions may exist.
  Record the exact stable account IDs from the ordinary authenticated
  administrator account directory when creating the users, without logging
  passwords or session tokens. The script checks the expected IDs and
  un-enrolled state before participant login and before any enrollment.
- An authorized guest administrator must explicitly create a root-owned
  regular file `/etc/usecloud-qa/family-native-smoke.json` (mode 0644,
  not group/world writable, under a root-owned non-writable parent). It
  records the operator-authorized existing QA binding, not a new production
  trust credential. Replace all illustrative values below (including
  instance ID and account IDs) with independently confirmed guest values:

  ```json
  {
    "origin": "https://127.0.0.1:8443",
    "runId": "qafam001",
    "source": "09996221e8077597a4932fab14f1d5760a3ae0c8",
    "instanceId": "<64 lowercase hexadecimal characters from trusted QA provisioning>",
    "accountIds": {
      "owner": "owner",
      "a": "<fresh A account ID>",
      "b": "<fresh B account ID>"
    }
  }
  ```

  If the existing QA endpoint is not a trusted HTTPS loopback origin, do not
  reconfigure it or bypass the guard; report the prerequisite as unavailable.

## Run once

From the checkout containing this artifact, with the guest-local marker
above. Type passwords without terminal echo; do not put them on command
lines, in files, screenshots or logs. Run with no DEBUG/PWDEBUG; no tracing
or persistence of browser session state is configured.

```bash
export USECLOUD_FAMILY_QA_RUN=qafam001
read -rsp 'QA owner password: ' USECLOUD_FAMILY_QA_OWNER; echo
read -rsp 'QA account A password: ' USECLOUD_FAMILY_QA_A; echo
read -rsp 'QA account B password: ' USECLOUD_FAMILY_QA_B; echo
export USECLOUD_FAMILY_QA_OWNER USECLOUD_FAMILY_QA_A USECLOUD_FAMILY_QA_B
# Optional: USECLOUD_CHROMIUM=/usr/bin/chromium if that is the approved guest browser.
node core/frontend/acceptance/family-native-smoke.mjs
result=$?
unset USECLOUD_FAMILY_QA_RUN USECLOUD_FAMILY_QA_OWNER USECLOUD_FAMILY_QA_A USECLOUD_FAMILY_QA_B
printf 'Exit %s\n' "$result"
```

Before any credential is sent, every independent context checks the exact
HTTPS origin, existing QA marker, exact Core build identity and unauthenticated
session; redirects are rejected. Sign-in uses the supported Core login API
with no redirect-following, then the ordinary authenticated browser routes
and cookies. The browser refuses non-origin requests and service workers.
The script checks real authenticated principal IDs/roles against the local
operator record, verified Files 0.7.0 and initially un-enrolled accounts.
It enrolls only the two explicitly named accounts through Settings, then
checks their empty Family views. It uses independent browser contexts at
compact and desktop sizes and runs ordinary operations: own folders and
byte-confirmed downloads, an independent second session of A with the same
principal ID and a distinct server session ID, single-folder View, ordinary
Edit upload, explicit
revoke, re-share, exclusion and explicit rejoin of the same recipient.
Rejoin must restore only that account's private bytes; previous grants are
not restored. Sender's private and shared documents remain byte-identical.

A's first context is explicitly logged out after the second session reads
its document. The first must return 401 to the ordinary session endpoint;
the surviving A context must observe only its own active session in the
normal /api/v1/sessions response. No cookie replay or token disclosure is
used. Only a successful completion and confirmed session cleanup print PASS.
Failures print a fixed phase (no credentials or API response dumps) and
exit nonzero. Cleanup logs out isolated sessions on the same verified QA instance,
requires 204 for a live logout and confirms 401 afterward before closing
the browser. A changed or unavailable instance blocks further credential use
and cleanup is reported unconfirmed (not retried).
The synthetic data/memberships remain intentionally in QA for review;
there is no automated account or file deletion. A failed/partial run is
not automatically retried: review the synthetic state manually and create
fresh accounts and marker for another authorized run. Never repair or
reinitialize an existing Family root just to make this smoke pass.

## Evidence boundary

Cloud authoring only: JavaScript syntax check, targeted ESLint/Prettier,
four in-memory Node guard contract tests, and negative local guard
execution with no marker / no guest. The latter
must exit 1 before launching Chromium or contacting a server. Native
Family smoke, actual authenticated guest sessions, storage bytes and
physical devices: **NOT RUN** until an authorized guest run is recorded.
