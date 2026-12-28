# Reviewing strict Home screenshots

Use **Storage frontend → Home strict visual regression** on the exact PR merge
checkout. The reference renderer is the GitHub-hosted Ubuntu 24.04 x64 job,
Node 24, npm lockfile and Playwright's bundled headless Chromium. The runner
image can change. Compare the logged image version, browser probe, fontconfig
family/style/version inventory hash and sans match before comparing runs.
The font hash describes available fonts, not the glyphs used on each page.
[Playwright explains why renderers differ](https://playwright.dev/docs/test-snapshots).

## Reproduce the existing job

In a fresh checkout of the recorded merge SHA, after reviewing the code, run
the same commands on a matching disposable runner. No credentials are needed
by the tests. Use the actual PR head, base, run and attempt as independent
review inputs. A local replay has its own identity and cannot replace hosted
evidence.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run build:shared
./node_modules/.bin/playwright install chromium
export CI=true PLAYWRIGHT_HTML_OPEN=never
result=0
npm run visual:test -w @usecloud/core-frontend -- \
  tests/home-friendly-ux.spec.ts tests/overflow.spec.ts \
  --grep 'visual.*Home |very long system strings' \
  --reporter=list,html,../../scripts/ci/home-reporter.mjs --update-snapshots=none \
  --workers=2 || result=1
for viewport in compact medium desktop large; do
  node core/frontend/scripts/collect-home-visual-diagnostics.mjs "$viewport" || result=1
done
exit "$result"
```

The sidecar records attempt zero only, even when a retry succeeds. Nine cases
per viewport cover eleven named assertions. An empty actual/diff on a passed
comparison means Playwright emitted no failure files. Never substitute the
baseline for a captured actual. The extra browser launch probes the installed
binary using the same launch options. No second visual suite runs.

## Independent review

1. Read the exact head, base, checkout, run ID and attempt from GitHub.
   Record the per-viewport manifest SHA-256 from the **Collect** log separately
   from the download. The log also contains comparison hashes if the artifact
   expires. These hashes support comparison, not visual approval or signing.
2. Within three days of failure use the signed-in Actions run page or
   [authorized GitHub CLI](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/download-workflow-artifacts).
   Use an empty scratch directory per viewport. Keep artifacts private to
   authorized reviewers. Never execute downloaded files or print download URLs.
3. In a clean checkout with the merge and both parents available, use reviewed
   verifier code. For a clean-Home-only change require both everyday controls
   in each of the four profiles (eight controls total).

```sh
dir=$(mktemp -d)
gh run download "$run" -n "home-visual-$viewport-$run-$attempt" -D "$dir" &&
node scripts/ci/home-verify.mjs "$dir" "$digest" "$head" "$base" "$checkout" \
  "$run" "$attempt" "$viewport" home-friendly-light home-friendly-dark
```

The verifier checks the logged digest, merge parents, inventory, expected
images, exact first-attempt assertions and unchanged control bytes against
base. Only the existing first-attempt PNG allowlist is uploaded, up to 34
images per viewport and 5 MiB each, plus the manifest. Review each complete
expected/actual/diff triple by eye. A skipped case, missing comparison,
unrelated functional error, changed control, inaccessible ZIP or wrong
renderer leaves review on hold. No baseline update is implicit.

For #194 the old artifacts predate this format. A 403 requires authorized
access to the existing run or a fresh Storage run after the evidence workflow
is integrated and the PR is synced. Compare both clean themes in all four
profiles. Local Debian captures cannot approve the canonical change.
