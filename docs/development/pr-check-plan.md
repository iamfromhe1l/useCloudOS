# Reviewing the PR check plan

Open **PR path plan → plan → Summary** on the current pull request to main.
The job has no path filter. It checks the plan, including its own fixture tests.
It never waits for other jobs or declares their success. Keep reviewing the
current Actions results and any required independent design and architecture
reviews. No branch rules change.

| Output        | Review action                                                                                                                              |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| UNVERIFIED    | A path matched. Find the exact workflow file and job for this revision. Missing, skipped, cancelled, failed and pending jobs do not count. |
| NOT_EXPECTED  | No matching PR path. This says nothing about test success.                                                                                 |
| gaps          | Review each uncovered area separately. The optional evidence check refuses to clear gaps, even with green matching jobs.                   |
| Rejected plan | Resolve unknown paths, workflow drift or incomplete history. Do not interpret an absent plan as approval.                                  |

The nine existing jobs remain independent. File names plus job IDs distinguish
several checks called frontend. The plan only covers same-repository public
PRs. Other sources fail the scope check before checkout. Merge conflicts or
Actions restrictions can prevent a pull_request event from running. A changed
base requires a fresh merge revision and evidence. A PR can modify the planner
itself, so review changes to this policy independently.

## Reproduce

Use Python 3 and Git in a clean full checkout of the PR merge commit. Supply
the exact base and topic commit IDs from that event. HEAD must have those two
parents in that order. The planner compares the unique merge base with the
topic head, excluding base-only changes. NUL-delimited Git paths include
deletions and both sides of a rename. A large diff can include more paths than
Actions evaluates. The planner reports that risk above 300 paths, without
dropping paths or assuming delivery.

```sh
python3 -IB -m unittest discover -s scripts/ci -p 'test_*.py'
python3 -I scripts/ci/plan.py --base "$BASE_SHA" --head "$HEAD_SHA" --pr "$PR_NUMBER"
```

For a separate consistency check, append `--evidence /path/to/results.json`.
Use a JSON array with one row per expected external job. Copy the five
identity fields from the independently verified PR merge and check each
job against its latest Actions run. For example, a synthetic row has this shape.

```json
[
  {
    "repository": "iamfromhe1l/useCloudOS",
    "pr": 777,
    "base": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "head": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    "merge": "cccccccccccccccccccccccccccccccccccccccc",
    "check": "core-backend.yml/native",
    "event": "pull_request",
    "run_id": 100,
    "attempt": 1,
    "job_id": 200,
    "status": "completed",
    "conclusion": "success"
  }
]
```

MATCHED means the supplied rows agree with the plan. This offline tool
cannot authenticate an export, detect a withheld later attempt or establish
which checkout a job actually tested. Check provenance and freshness in
Actions. Never accept a PR-provided report as independent evidence. For a
docs-only change with no external checks, an empty array yields
NO_EXTERNAL_CHECKS. The hosted plan does not consume submitted evidence.

## Maintain the matrix

Review the trigger, job condition, job ID and commands whenever an existing
workflow changes. Update its exact PR paths and SHA-256 in
`scripts/ci/checks.json` only after that review. The current pinned files
use one job each, literal paths, directory prefixes ending in `/**` and a
single filename wildcard. New workflow shapes require new tests and an
explicit policy change. The planner excludes its own job. New unrecognized
areas fail closed rather than inheriting a generic success.

Known gaps include auth and gateway paths that trigger Files without the
Core test/vet selection, unselected platform, database and command paths,
and shared manifest changes that trigger broad builds without proving a
dedicated unit suite. Trigger coverage is checked per path even if another
file happens to activate a missing workflow. The gap list is conservative
and not an exhaustive test coverage report. Follow up with owners on those
selectors, shared package unit jobs and redundant Core frontend work before
considering any reduction to the existing suites.
