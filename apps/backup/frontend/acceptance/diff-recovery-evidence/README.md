# Restore a saved version from snapshot changes

Local Chromium 156.0.8078.79, reduced motion, synthetic HTTP on the production
Core preview at 63358d6035add5ce493e175a9ca43b0846c5e980. Both Backup versions
were built with Vite from this base and the candidate in this commit.
No live repository, user files, or protected service is involved.

Open Backup → Restore → October 3 → Compare snapshots → March 1 → Compare.
Each before/after pair centers the same changed row (Notes/Plan.txt, 25 bytes
on each side). Before uses a separate build from the base Git archive.
The editor shows From · spring. The destination frame focuses Review copy.
Forced colors show focus after Close copy review. No write is needed to
capture any frame.

The candidate flow is in nested-recovery-zoom.pw.ts. Desktop is 1440×900,
compact is 390×844. Both narrow profiles start at 320×844. Root doubles the
root text size. Zoom uses Chromium page zoom 200% with measured viewport
160 CSS pixels and DPR 2. SHA256SUMS covers the original viewport PNGs.

The separate nested-recovery.pw.ts tests check both directions with different
synthetic bytes of equal size, the request order, exact revision, unsafe
interruptions, and return focus. These images are review evidence only.
