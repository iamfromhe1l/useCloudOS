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
- On a compact device, sign in as an ordinary member, create two personal
  folders, upload one distinct document into each.
- Independently sign in as that same member on a second device. Download
  the saved documents and compare their bytes to the originals.
- Explicitly grant View on exactly one folder to another enrolled account.
  Sign in as that recipient, verify only that folder appears in Shared with
  me, download the exact bytes, and confirm upload and onward sharing are
  unavailable. As the folder owner, change that grant to Edit. As the
  recipient, upload a distinct synthetic file in the granted folder and
  confirm onward sharing is still unavailable. Revoke the grant and verify
  the folder disappears for the recipient. Re-grant View before the
  exclusion step so it can verify that an active share is removed.
- An administrator excludes the first member. Reopen Files in both member
  sessions and check that Family is no longer offered. Reopen the recipient
  session and check the share is gone.
- Explicitly re-enroll the same account. Verify both own documents are
  preserved, old outgoing and incoming grants are not restored, and the
  recipient still sees no share. Do not delete or purge private data to clean
  up; follow the existing approved operator procedure.

Physical phone/second device, actual authentication, signed Debian
installation, filesystem isolation and physical NAS: NOT RUN. No change to
Family access policy, application versions, or Backup is part of this test.
