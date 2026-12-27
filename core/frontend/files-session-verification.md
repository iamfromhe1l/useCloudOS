UC-1227-FILES-SESSION-VERIFY — local only, compact Chromium, synthetic API.
Parents 5726043329ac871e05fd068a347c458c706ff3b8 and 9441752f61b18ebe98b684fbb0dca13885740e67.
From core/frontend with shared packages built:
npm run build -w @usecloud/files
npm run build
USECLOUD_CHROMIUM=/usr/bin/chromium npx --no-install playwright test -c verify.config.ts --project=compact

Expected RED. First POST is held across offline and online. During the held session GET,
the Core dialog is open and visible but aria-hidden=true with Files modal open.
Return 204 for the first move. Playwright's request event for the next move wins
the race before the session response is released (total test 2.8 s including navigation).
Route interception logs the second POST after the release marker because the
route callback runs after the request event. The final assertion counts both
intercepted POSTs. Home and removal checks passed. No server-side effects tested.
