# Reviewing a Store update

Open the app's details in Store, then choose **Compare update access** above
**Update history** and **Technical details**. Space or Enter toggles the review.
The existing Update button opens a separate confirmation flow.

Read the installed and target version labels first. For each permission the
review compares both manifests and shows the installed app's recorded grant.
A new request can be ungranted. A permission no longer requested can still be
granted on the installed version. A continuing request does not imply a grant.
Account-specific effective access is separate. Check publisher information
and review the package before deciding. No update or grant is sent here.

If either read fails or is in progress, wait for confirmation or use the
existing retry controls. An incomplete or inconsistent grants list yields
unknown grants. Reopen the review after a package change.

Administrators see the most recent recorded app outcome first. Core's history
only supplies times and results for this app ID. A previous rollback is not
evidence that this target failed or that the installed version is healthy.
This page never looks up an individual attempt. The history cache is scoped
to the confirmed administrator and app. Session loss hides history.

## Browser evidence

Synthetic registry, catalog and history responses in
`core/frontend/tests/store-update-review.cases.ts`, registered by
`store-updates.spec.ts`. The comparison checks keyboard focus, app grants
distinct from effective permissions, no writes or individual attempt reads,
shell geometry and axe serious/critical violations. Failure and recovery
are covered by `store-detail-status.cases.ts`.

[Desktop dark](desktop-dark.png) · [Desktop light](desktop-light.png) ·
[Compact dark](compact-dark.png) · [Compact light](compact-light.png) ·
[Historical outcomes](history.png)
