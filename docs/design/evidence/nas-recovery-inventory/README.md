# NAS recovery inventory · Settings → Apps → Prepare migration checklist

[Before](before/) at e971afd7411a14f559f703891f3d561911d060dc and [after](after/) use
the same Files and Backup manifest fixtures, 1440×900 and 390×844 in both
themes. The filter and text-size examples use a separate synthetic registry
with container, native and external applications. No real accounts or files.

1. Baseline audit: the two lists required reading the whole inventory before
   reaching the recovery steps. App names and versions offered no storage clues.
2. The first pass added grouped manifest declarations beside each portable row.
   Review exposed a cramped checklist at 200% root text. The final layout wraps
   the icon onto its own line when there is too little room for a useful column.
3. Final review: check the selected filter, counts, explicit unknown state,
   keyboard focus on the recovery target, and the disabled download during
   refresh. The recovery shortcut skips long lists. Filters only change the
   display, including when fewer rows match than the exported inventory.

## Reading the evidence

The existing registry supplies manifest runtime type and requested permissions.
An app-data declaration is a request, not proof of persistence, used space or
a restorable backup. Neither the absence of this declaration nor an unknown
runtime implies there is nothing to protect. Duplicate IDs do not identify a
unique manifest. Only portable rows participate and groups can overlap.
Publisher revocation is shown independently of storage declarations.

The registry contains no per-user proof of access to Backup and no snapshot
coverage for these apps. Settings never reads Backup, app paths, credentials or
repository contents. Use Backup through its normal authorized entry point to
check selected Shared sources and test a restore. App exports, platform
configuration and registry recovery require separate verification. No plan,
grant, backup or installation is created. JSON remains ID, name and version only.

## Reproduce

From core/frontend with workspace dependencies and shared packages built:

```sh
npm test -- MigrationSettings migrationInventory
USECLOUD_SETTINGS_EVIDENCE=/tmp/recovery-review npm run visual:test -- tests/settings-friendly-ux.spec.ts --project=compact --project=desktop -g 'Settings (migration|recovery)'
npm run visual:test -- tests/migration-inventory-roundtrip.spec.ts tests/migration-inventory-handoff.spec.ts --project=desktop --project=compact
```

The local run used cloud Chromium with a temporary executable path and Vite
port. The 200% checks resize root text, not native browser zoom. The existing
Settings harness checks keyboard interaction, geometry and axe serious/critical
findings. Independent architecture and design reviews are still required.

## Registry denial and recovery

The two dark recovery-denial captures show Settings after a synthetic 403,
a retry returning 503 and reopening the screen. No stale names, identifiers,
versions or declarations may reappear. A query-scoped, in-memory block lasts
until a successful server read with an applications array. Manual cache writes
do not clear it. Session teardown discards the old query. An indeterminate
transport or decoding TypeError hides the inventory without claiming a denial.
This view still issues no requests. Its test drives the existing shell refresh.
