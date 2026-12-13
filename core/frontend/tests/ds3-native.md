# Disposable Debian lifecycle entry point

Use a fresh registry and storage for each app and each clean/update sequence.
Build Core and Files 0.6.0 / Containers 0.3.0 from
`072847be342d65bebc81b8d36fbbc007c6345597`, and Files 0.4.0 / Containers
0.2.0 from `a4854240db8b979a1a954a9f7056feb936ca7aed`.
The guest harness must sign both versions using a separate ephemeral test
publisher and provision its public trust, a synthetic owner and the isolated
loopback Core proxy with matching public origin. Never use development auth.
The browser receives only the fingerprint, never the signing key.

From core/frontend run `npx --no-install playwright test -c playwright.ds3-native.config.ts`.
Set exactly one prefix, USECLOUD_DS3_FILES_ or USECLOUD_DS3_CONTAINERS_.
Supply PHASE (clean or update), ORIGIN, PASSWORD (injected privately),
INSTANCE_ID (exact raw /api/files-acceptance-instance response), PUBLISHER_KEY,
NEXT_PACKAGE and NEXT_SHA256. Update also needs BASE_PACKAGE and BASE_SHA256.
Digests, instance ID and publisher fingerprint are 64 lowercase hex digits.
Containers needs CONTAINER_ID from scripts/ds3-containers-volume-guest seed.
Use USECLOUD_CHROMIUM if supplying the browser executable.

After a successful phase, restart the same disposable instance through the
guest harness and rerun with verify-clean or verify-update respectively.
Keep identity, credentials, publisher, candidate digest and container ID.
Check the guest volume separately using the helper's verify mode against
the original seed evidence. Neither restart nor signing is simulated here.
Do not enable traces, debugging or recordings in a credentialed run.
