# Settings · Storage · Compare space

Production Core frontend in Chromium with synthetic HTTP responses. These are
diagnostic captures, separate from the visual regression baselines. No physical
disk or live service was queried.

Open Settings → Storage, below the transfer estimate. Save first reading and
Compare now each request a fresh filesystem list. The received times are local
browser times, fixed ten minutes apart in the paired example. Start over clears
both readings without requesting another. Closing Storage discards them.

- **Before** shows the end of Storage on
  `288647bfa3723121d95eae21eefb54de79c4c6f8` with a 10 GB estimate.
- **Start** and **pair** use that same estimate in the candidate build.
  The /data reading goes from 96 to 98 GB used and 30 to 27 GB available.
  Access changes to read-only. Both numbers for / are unchanged. The overview
  and estimate keep their own readings. These are logical paths, not a claim
  that the underlying devices are identical or independent.
- **Data** and **forced** show additional scroll positions at high zoom.
  Small, compact, medium and desktop widths are 320, 390, 768 and 1440 px.
  Root doubles the root font at 320 px. Zoom uses Chromium's real 200% setting
  at 320 px (160 CSS px). All profiles use light and dark themes.
- **Saved**, **failed**, **resized** and **denied** are extra 390 px captures
  with a synthetic non-admin account. The clock is fixed for these captures.
  A 503 does not produce a pair. An explicit second attempt reports a changed
  capacity at /data and a one-byte increase at /. In a separate pair, a 401
  removes the first reading.

Build Core, set `USECLOUD_STORAGE_EVIDENCE` to a separate output directory and
run `tests/storage-overview.spec.ts` with `--grep 'Compare space'` and the compact,
medium and desktop projects to capture the comparison scenarios. The before and
extra non-admin captures were taken separately. Check these files with
`sha256sum -c SHA256SUMS`.
