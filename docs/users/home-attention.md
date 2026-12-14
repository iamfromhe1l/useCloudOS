# What needs attention on Home

Home already shows server response, data capacity and application availability.
The attention section is a small, read-only shortcut to existing screens when
a current reading requires attention. It is not a monitoring or repair system.

- **Data storage:** the confirmed /data filesystem has 10% or less available
  (unrounded ratio). The link opens Settings → Storage. This is a simple
  presentation threshold, not a quota, disk health check or per-user limit.
- **Apps:** only a confirmed administrator sees the count of installed apps
  whose registry status is failed. The link opens Settings → Apps. Stopped
  apps are not assumed to have failed. No raw errors, filenames, identities or
  other account data are included.
- Missing, invalid and failed refresh results are already described as pending,
  unavailable or unknown on Home. A warning is shown only after a successful
  completed reading; while that metric is actively refreshing or paused, its
  previous warning is withheld. A passive cache TTL alone does not hide a
  successfully completed warning. The attention section never reports “all
  clear”; its absence is not a health guarantee. If a refresh removes the
  currently focused warning link, keyboard focus returns to the Home overview
  heading; other focus is left unchanged.
- Backup is independently installed and has no verified Home-wide summary
  contract. Home does not infer successful backup or recovery from an app
  being installed/running. Use Backup itself to inspect confirmed copies and
  tested recovery.

No new permissions, service calls, automatic cleanup, restart or backup
actions are introduced. The synthetic HTTP browser regression covers low
space, application failure, role separation, unavailable readings and
navigation. A native server and real disk/application failure are not tested.
