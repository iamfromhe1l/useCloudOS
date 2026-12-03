# Backup local recovery acceptance

This milestone covers local encrypted, per-plan backups of a file or folder.
External media must be preconfigured by the administrator. Cleanup, deletion,
automatic pruning and changes to Core permission contracts are outside this
milestone.

Use disposable data and a separate Debian/systemd Core with the supported
Restic version. Follow the [Backup guide](README.md) to prepare the fixtures
and packages.

- Verify fresh Store installation and package update from the accepted
  baseline. Existing plan IDs, schedules, repository paths, passwords and
  snapshots must remain usable without migration of stored backups.
- Keep a manual file plan and a scheduled folder plan with a nested file and
  an empty folder. Verify pause and resume across a service restart. A skipped
  interval must not launch during the pause or be replayed after resume.
- Restore two versions and compare bytes. Trial restore and integrity status
  must identify their actual scope and survive restart without reporting a
  result for another plan or snapshot.
- Exercise a missed or interrupted operation and unavailable storage. A failed
  run must not appear as a successful snapshot. Any read-only retention preview
  must leave all snapshots available.
- Follow the recovery instructions in a clean directory without Core, with
  a copied test repository and the matching separately exported password.
  Verify contents and that a repeated recovery does not overwrite existing
  output. A recovery guide must not contain a password.
- Record Go race, vet, real Restic, Store/systemd, browser and visual evidence.
  Distinguish interface fixtures from the native integration and list any
  unverified physical storage or cross-machine scenario.

## Repeat the 0.14.0 to 0.15.0 Store check

Build Backup 0.14.0 from `662bd8b27f3c0aae2951b8459a0a5c6ce8079bff`
and Backup 0.15.0 from the candidate under test. The candidate must include the
separate recovery-kit route introduced in
`a1d988c8251bb457dfe98c5e3a695c1e368042cb`. Record the exact tested commit.
In the clean test guest, prepare the shared storage fixtures:

```sh
mkdir -p /data/shared/upgrade-folder/nested /data/shared/upgrade-folder/empty
printf '%s' 'Upgrade file fixture' > /data/shared/upgrade-file.txt
printf '%s' 'Upgrade folder fixture' > /data/shared/upgrade-folder/nested/sample.txt
```

Point the frontend proxy at the disposable guest and supply both packages:

```sh
VITE_API_PROXY_TARGET=http://127.0.0.1:18080 \
  USECLOUD_BACKUP_LEGACY_PACKAGE="$PWD/artifacts/backup-0.14.0.usecloud" \
  USECLOUD_BACKUP_PACKAGE="$PWD/artifacts/backup-0.15.0.usecloud" \
  npm run visual:test -w @usecloud/core-frontend -- --project=desktop --reporter=list backup-store-upgrade.spec.ts
```

The guest needs its isolated loopback development session and unsigned-package
development install enabled. The scenario creates two plans in Store-installed
0.14.0, upgrades in place through Store, and compares the plan histories,
password exports and restored bytes. Set `USECLOUD_BACKUP_SCREENSHOTS` to
capture the final readiness view.

For the resume check, advance only the disposable guest’s clock by eight
hours after the Store scenario passes. Restart `usecloud-app-backup` inside
the guest, then run the same Playwright spec with
`USECLOUD_BACKUP_UPGRADE_CASE=resume`. This phase opens the paused folder
plan and checks that resuming it leaves the job history unchanged.
