# UC-1227-FILES-SESSION-VERIFY · final compact Chromium run

- Core #144 at 2bf60fce0ee8b147df3d91806b34c61ae0a42a0b
- Files #146 at 858ef4f40dd3cd911fd3b7afc4f9343d8aaa70a3

The earlier failing test on this branch describes the previous pair. This directory
preserves the final run separately. The test branch itself does not ship the fixes.
The Files source tree matched #146 and the Core frontend matched #144 except
for the local test, its config and the earlier evidence note. The built Files
assets from #146 were served by the existing synthetic filesFixture.

The two .ts.txt files preserve the exact executed bytes. Their paths in the
combined checkout were core/frontend/tests/files-session-verify.spec.ts and
core/frontend/verify.config.ts. From core/frontend the executed command was
`USECLOUD_CHROMIUM=/usr/bin/chromium ../../node_modules/.bin/playwright test -c verify.config.ts --project=compact --workers=1`.

chromium.txt is unedited stdout/stderr. last-run.json is Playwright's last-run
record. SHA256SUMS covers the exported files. Verify with `sha256sum -c SHA256SUMS`.

Three synthetic cases passed. Files detached on offline and the offline dialog
was accessible by role. The first move response was released while the session
GET was held. Only One.txt was intercepted before session release and through
the final check. Changed user or role led to Home with no old Files element or
One.txt label. Unchanged identity returned to Files. This checks browser request
ordering, not whether the first write committed on a server. No native run.
