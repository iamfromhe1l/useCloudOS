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
