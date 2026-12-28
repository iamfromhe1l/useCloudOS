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

## Core and shared manifest coverage

Core backend selects the entire Core Go module, including commands and
migrations. One uncached race run and vet cover all former package selections.
The native Files gateway fixture remains in Files backend. The live Debian
identity test remains opt-in. Core reports these exclusions explicitly.
Packages with no tests are listed separately.

On the hosted Ubuntu runner, scripts/ci/core-contracts.sh requires preinstalled
PostgreSQL 16 tools. It initializes a disposable cluster with peer authentication
in a fresh private directory, rejects host authentication, disables TCP and
stops only this cluster on exit. The existing process-restart test owns another
temporary cluster. No service installation, production URL or secret is needed.
The job requires all six database-backed cases, including registry and sessions,
Family migration/reopen and process restart, install receipt storage and HTTP,
and the protected update plan. Missing results or unexpected skips fail the job.

Changes under packages/manifest select both Core backend and Storage frontend.
The latter reuses its locked dependency install to run the manifest suite.
The Go parser, standalone schema and TypeScript parser read the same OCI
admission vectors. The report must contain the named shared assertion,
both acceptance and rejection vectors, and no pending assertions. An omitted
valid flag in the corpus means rejection. The example and application manifest
inputs used by these tests also select their consuming workflows.

Run the planner and report regressions with the unittest command above.
For a negative check in a disposable copy, flip the first valid flag in
packages/manifest/testdata/oci-config.json. Both TestOCIConfigContract and
the matching Vitest assertion should fail on that case. A local Go run without
PostgreSQL can exit zero while skipping integration tests. Piping its JSON to
python3 -I scripts/ci/contracts.py go must reject the incomplete evidence.

Remaining gaps include direct registry package tests, packages with no
dedicated tests, full workspace module coverage and the offline APT registry
fixture. Broad shared frontend selectors remain independent. Review duplicate
work before changing any of those suites. Trigger coverage is computed per
path and does not guarantee delivery or a passing job.
