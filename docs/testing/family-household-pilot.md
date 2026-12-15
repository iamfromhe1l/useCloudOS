# Family household pilot

The #100 regression matrix already covers one synthetic session switching
actors, folder creation, nested upload/download, View/Edit, explicit grant
removal, membership exclusion and re-enrollment. The added scenario uses
four independent Chromium contexts (two for the same ordinary account),
with one compact and three desktop viewports. Only an in-memory fictional
server fixture is shared. Attachment reads return the actual bytes submitted
by the browser, not a predetermined response. This tests UI integration and
session-independent response handling, not actual authentication or storage
isolation.

Run from the repository root after building shared and Files:

`npm run build:shared && npm run build -w @usecloud/files && npm run build -w @usecloud/core-frontend`

`cd core/frontend && npx --no-install playwright test --config playwright.family-space-integrated.config.ts family-household-pilot.spec.ts --project=compact`

## Real pilot checklist (not executed)

See the [QA handoff](household-pilot-qa-handoff.md) for the current evidence
and pilot admission criteria.

- On an authorized disposable household installation, enroll existing test
  accounts through Settings. Use a temporary synthetic text document.
- In a compact viewport, sign in as an ordinary member, create two personal
  folders, upload one distinct document into each.
- Sign in as that same member in an independent browser
  session. Download the saved documents and compare their bytes to the
  originals. Qualify a physical phone and second device separately.
- Explicitly grant View on exactly one folder to another enrolled account.
  Sign in as that recipient, verify only that folder appears in Shared with
  me, download the exact bytes, and confirm upload and onward sharing are
  unavailable. As the folder owner, change that grant to Edit. As the
  recipient, upload a distinct synthetic file in the granted folder and
  confirm onward sharing is still unavailable. Revoke the grant and verify
  the folder disappears for the recipient. Re-grant View and confirm the
  recipient can read the first member's shared document again.
- Have the recipient create a separate personal folder with a different
  synthetic document and grant View on it to the first member. As the first
  member, verify that folder appears in Shared with me and compare the
  downloaded bytes. Confirm both shares are active in the respective
  recipient sessions immediately before exclusion.
- An administrator excludes the first member. Reopen Files in both of that
  member's sessions and check that Family is no longer offered. Reopen the
  other member's session and check the excluded member's share is gone.
- Explicitly re-enroll the same account. Download both original personal
  documents and compare their bytes. In the re-enrolled member's Shared
  with me, verify the other member's folder is absent. In the other member's
  Shared with me, verify the re-enrolled member's folder is absent. Verify
  the other member's own synthetic document remains readable. Follow the
  existing approved operator procedure for cleanup and retain private data.

Physical phone/second device, actual authentication, signed Debian
installation, filesystem isolation and physical NAS: NOT RUN. No change to
Family access policy, application versions, or Backup is part of this test.
