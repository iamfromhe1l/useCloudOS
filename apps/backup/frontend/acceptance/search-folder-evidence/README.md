# Snapshot search folders

Synthetic Backup in the production Core shell with local Chromium and intercepted HTTP. Open Backup → Restore → Backup date → Search snapshot. These PNGs document the interaction, outside the visual regression baselines.

- `before-*-results` uses main `934bb6c7120595d501b6a7f8d6dbe17b5ae9b231`. `after-*-results` uses the same literal query and snapshot fixture from `nested-search.pw.ts`. Only the folder adds Open folder. The two eligible file actions still open Restore as a copy.
- `*-folder` shows the focused folder in `nested-search-folder.pw.ts`. Search once for `plan`, open `A/Plans` and verify the nested Unicode path. The sibling `A/Plans-old` and the second `B/Plans` are excluded. Back restores keyboard focus to the exact result.
- `*-forced` shows the separate empty folder `B/Plans` with the download button focused in forced colors. Moving focus sends no download request.

Both themes use reduced motion. Desktop, medium, compact and small use 1440, 768, 390 and 320 px respectively. Root uses 320 px with 200% root text. Zoom uses Chromium 200% at physical 320 px with measured 160 CSS px and DPR 2.

Search reports must be complete and revision-bound. Matching a directory by literal full-path substring also matches every descendant. Opening filters that report by the exact slash-delimited prefix. Only explicit TAR download uses the existing subtree request with both legacy guards. The browser verifies the response envelope, length and framing. Member validation belongs to the existing gateway and service, which these HTTP fixtures do not exercise.

Production Backup index.js SHA-256

- Before `b3f49ef422fd8202240a74f30fb8eb4db2bf80f5e4f78942d88836c462ef89e9`
- After `9a3221e37f994dfe6b66d6a48f2521812bddeb2172ed2a4dd767a91884c90700`

Run `sha256sum -c SHA256SUMS` in this folder to verify the PNGs.
