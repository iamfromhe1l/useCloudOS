# Ring clearance and ActionGroup forced-colors review delta

Actual compact Home production build, 390 × 844, system Chromium, synthetic
storage responses (94% and 100% available), both themes. Enlarged measurements
wait for computed 38px label font versus 19px normal, and settled fonts.
The test measures the rendered text Range rectangle and the ring's inner
radius transformed into screen coordinates. Every corner clears the inner
stroke by >1 CSS px.

| Available | Text scale | Label width × height | Inner diameter | Minimum clearance |
| --------- | ---------- | -------------------- | -------------- | ----------------- |
| 94%       | 100%       | 39.14 × 23           | 65.28          | 9.76              |
| 94%       | 200%       | 78.27 × 44           | 120.35         | 14.95             |
| 100%      | 100%       | 49.88 × 23           | 65.28          | 5.04              |
| 100%      | 200%       | 99.72 × 44           | 120.35         | 5.41              |

Identical measurements in both themes; enlarged captures use forced colors.
Group border is owned by the shared UI primitive and computed at 1px.
Compact Chromium 2/2 passed, including existing axe and no-overflow checks.
Build: Core 146.1/150 KiB JS gzip; 15.7/40 CSS; 73/150 locale fonts.
No full matrix rerun or consumer modifications.
