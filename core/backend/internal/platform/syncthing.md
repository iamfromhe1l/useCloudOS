# Store · Syncthing candidate

GET /api/v1/store/candidates/syncthing with the current same-origin admin
session, no query or body. Require status 200 and this exact closed JSON
object. Discard cached evidence on refresh, denial, session change or error.
An upstream tag and commit identify a release only. The linked SLSA v1
descriptor references an unread statement. No publisher or image provenance
has been authenticated. Publication time is not a live observation.

```json
{
  "metadata": {
    "release": "v2.2.0",
    "publishedAt": "2026-12-08T10:17:33Z",
    "source": "https://github.com/syncthing/syncthing",
    "revision": "4c7658921531133bfcb7f73679bf4263555d5332",
    "repository": "ghcr.io/syncthing/syncthing",
    "tag": "2.2.0",
    "platform": "linux/amd64",
    "indexDigest": "sha256:49a99e4b6c1304ecd7b726a0fc04c6481a51aa47b5b1cecfb7b595f2ef4f9078",
    "manifestDigest": "sha256:a250857548bf876094264846dc34fb3edfdb41421d84325596d16a138a21e4f5",
    "attestationManifestDigest": "sha256:11c88f9c11ea2dff08b8e58980611a6c3c836d164972effeaf7be1a176a7bddf",
    "predicateDigest": "sha256:76badc1695c6073ed0571ea254a853bb0106990cfc164a87fee3c20727c4637e"
  },
  "digest": "metadata-match-only",
  "slsaDescriptor": "linked",
  "statement": "unread",
  "provenance": "unproven",
  "package": null,
  "publisher": null,
  "approval": "none",
  "installation": "blocked",
  "layout": "blocked",
  "peerTraffic": "blocked",
  "device": "unknown",
  "mobile": "unknown",
  "placement": "unknown",
  "runtime": "unknown",
  "network": "unknown",
  "backup": "unknown",
  "syncIsBackup": false,
  "deletionsMayPropagate": true,
  "proposed": {
    "privateState": "retained",
    "syncFolder": "dedicated-rw-after-authorization",
    "gui": "separate",
    "lan": "default-off"
  }
}
```

Only the exact ErrDigestOnly outcome of the embedded [snapshot](../apppackage/upstreamlock/syncthing.md)
permits display. Missing session returns 401, denied or changed authorization
403, invalid shape 400, unsupported method 405 and unavailable evidence 503.
The route checks the live admin generation and absolute and idle deadlines
around verification. Auth.Protect retains its usual activity bookkeeping.
No installation, grant, route, pairing, build or backup is requested.

The official /var/syncthing layout cannot be represented by the logical
/config and /data proposal. These labels are not mount instructions.
The proposed private state requires separate protection. A dedicated sync
folder would require explicit authorization for reads and writes. No folder,
mode or device is selected. Administration and peer traffic are separate.
Peer traffic is blocked by the proposal. Actual network isolation is unknown.
Even receive-only synchronization can apply remote deletions. Protect
originals independently and verify restoration separately.

TestSyncthingCandidateHTTP uses a disposable USECLOUD_TEST_DATABASE_URL
and compares the protected response with the complete example above.
