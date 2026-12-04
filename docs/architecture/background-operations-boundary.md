# Background operations boundary

Status: first slice in progress. Backup and Store keep ownership of their work.
This milestone does not add a scheduler, shared database table or cross-user
history. It starts with a concise latest-operation summary within Backup's
already authorized per-plan view, not an all-app feed.

## Sources and authorization

- Backup owns its per-plan jobs. Its authorized state response can add an
  optional summary with an allowlisted kind, named status and UTC start time.
  Do not aggregate its raw state, paths, errors, snapshots or identifiers in Core.
- Store update history remains best effort, administrator-only and scoped to the
  application. Attempt reconciliation also requires the initiating user and
  exact attempt ID. Do not copy these records into another authorization domain.
- The bounded Core event bus may suggest a refresh, not prove an outcome:
  events are not persisted, can be dropped, and contain no progress.
- System Updates remain separate. Do not present an unauthenticated release or
  test package as an available update.

## Scheduled Backup failures

This scope replaces the earlier scheduled failure notification goal. Backup's
backend persists scheduled failures in its existing per-plan job history.
Authorized users see those failures in Backup Activity, including after
reopening the app. Activity is the only delivery surface for these failures:
there is no separate notification, Control Center entry, or native delivery
channel.

## Acceptance for the Backup slice

- A saved running operation is current only while that same plan still has its
  active execution in memory. An unconfirmed run is unknown, not completed.
- Render named outcomes including cancelled, interrupted and skipped. No
  invented progress percentage or follow-up action. Preserve existing
  history and measured progress.
- An absent field from an older service must not replace the existing history.
  A read failure must not present a stale last-known state as current.
- No new route, query, grant, schema, app installation or exposure of domain
  details in the summary. Test exact JSON, active/stale state and read-only
  rendering; capture UI evidence for desktop/compact and light/dark.
