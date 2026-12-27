# Family membership review

From Settings → Account & trust → Manage family, an administrator can compare
the listed members with the other eligible accounts. The directory describes
current membership only. It cannot identify former members, show documents or
confirm folder access. Enrollment and exclusion do not edit account roles.

The four PNGs show the production frontend after a synthetic enrollment and
matching roster read. A successful write without a matching account ID and
membership value cannot produce that confirmation. Refresh list reads the
directory without repeating the write. A later read cannot create a receipt
for an earlier change. Owners manage folder access separately in Files.

From core/frontend after npm run build:budget, run
`npx --no-install playwright test --config playwright.settings-family-integrated.config.ts --project=compact --project=desktop`.
The spec uses synthetic HTTP responses and exercises keyboard navigation,
geometry, axe, rejected writes, inconsistent reads and a compact-only check
that an unconfirmed or ordinary session never requests the directory.
These captures do not qualify native access, personal storage or recovery.
