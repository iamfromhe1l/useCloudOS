# Files queue during session verification

Synthetic compact Chromium, combined tree cbbf5caea48e6039664a57cd9c18119e27fee3d9.
Parents 5726043329ac871e05fd068a347c458c706ff3b8 (Files) and
9441752f61b18ebe98b684fbb0dca13885740e67 (Shell). Test-only branch.

From core/frontend with the workspace dependencies and shared packages built:

```sh
npm run build -w @usecloud/files
npm run build
USECLOUD_CHROMIUM=/usr/bin/chromium npx --no-install playwright test -c verify.config.ts --project=compact --workers=1
```

One run of three cases. All three failed both one-POST assertions. The first
POST and the reconnect GET have independent barriers. Only the first POST
is released while the session is pending. The second barrier waits for the
queue to finish or the element to unmount, without a timed release.

Observed order for each of changed ID, changed role and unchanged session:

```text
request One.txt initial
intercept One.txt initial
GET session
first response released
request Two.txt held
intercept Two.txt held
session response released
```

For changed ID or role, Home opened, the old Files element was gone and the
old file label was absent. For unchanged identity the gate closed and Files
remained mounted. The open native offline dialog had aria-hidden=true while
the Files modal was open. No actual account, storage change or server-side
authorization outcome is represented here.

ConnectionGate retains children while checking the session. The modal blocks
interaction but cannot cancel an existing queue. The Files guard still sees
the old connected element, permissions and route, and the synthetic writable
root answers before the session. Teardown on verified mismatch comes too late.

Minimal Files mitigation for this path: latch stop on offline and online on
the mounted queue, before awaiting verification, reject new starts while
offline, and retain the stop through reconnect. Reuse the existing guard
before each root read and after it before POST. Let the in-flight result
settle without assuming success. Never automatically resume the remainder.
Keep the Core identity reset and teardown. A shell-wide guarantee would
instead require detaching app runtimes when verification begins, with a
fresh mount after verification. Neither requires a user ID in HostContext.
