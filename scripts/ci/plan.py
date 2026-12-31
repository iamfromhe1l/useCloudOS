"""Offline path planning and optional consistency checks for supplied evidence."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]
SELF = "pr-plan.yml"


def require(ok, message):
    if not ok:
        raise ValueError(message)


def unique(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, "duplicate JSON key")
        result[key] = value
    return result


def read_json(path):
    return json.loads(path.read_text(encoding="utf8"), object_pairs_hook=unique)


def load_checks(root=ROOT):
    checks = read_json(root / "scripts/ci/checks.json")
    folder = root / ".github/workflows"
    actual = {f.name for f in folder.iterdir() if f.suffix in (".yml", ".yaml")}
    require(actual == set(checks) | {SELF} and SELF not in checks, "workflow inventory drift")
    for name, rule in checks.items():
        workflow = folder / name
        require(not workflow.is_symlink(), "unexpected workflow link")
        raw = workflow.read_bytes()
        require(hashlib.sha256(raw).hexdigest() == rule["sha256"], f"review workflow drift: {name}")
        # Exact shape of the pinned single-job files, not a general YAML parser.
        text = raw.decode()
        block = text.split("\n  pull_request:\n", 1)[1].split("\n\n", 1)[0]
        lines = ["    branches: [main]", "    paths:"] + [
            f"      - '{pattern}'" for pattern in rule["paths"]
        ]
        require(block.splitlines() == lines and rule["paths"], f"path drift: {name}")
        jobs = re.findall(r"^  ([\w-]+):$", text.split("\njobs:\n", 1)[1], re.M)
        require(jobs == [rule["job"]], f"job drift: {name}")
    return checks


def git(*args):
    return subprocess.check_output(["git", *args])


def changes(base, head):
    for sha in (base, head):
        require(re.fullmatch("[0-9a-f]{40}", sha), "expected full SHA")
        require(git("cat-file", "-t", sha) == b"commit\n", "expected commit")
    require(git("rev-parse", "--is-shallow-repository") == b"false\n", "incomplete history")
    bases = git("merge-base", "--all", base, head).decode().splitlines()
    require(len(bases) == 1, "missing or ambiguous merge base")
    # Include both names even when the new name falls outside the old trigger.
    raw = git("diff", "--no-renames", "--name-only", "-z", bases[0], head, "--")
    require(raw.endswith(b"\0"), "empty or incomplete diff")
    return raw[:-1].decode().split("\0")


def matches(pattern, path):
    if pattern.endswith("/**"):
        return path.startswith(pattern[:-2])
    require(re.fullmatch(r"[\w./-]+\*?[\w.-]*", pattern), "unsupported glob")
    return re.fullmatch(re.escape(pattern).replace(r"\*", "[^/]*"), path) is not None


def category(path):
    if path in ("AGENTS.md", "README.md", "LICENSE") or path.startswith("docs/"):
        return "documentation"
    if path.startswith("scripts/ci/") or re.fullmatch(r"\.github/workflows/[^/]+\.ya?ml", path):
        return "ci"
    if path == "examples/hello-app/manifest.yaml":
        return "example-manifest"
    if path in ("go.work", "go.work.sum", "package.json", "package-lock.json",
                ".npmrc", "eslint.config.mjs", ".prettierrc", ".prettierignore"):
        return "workspace"
    for pattern in (
        r"core/(frontend|backend)/",
        r"apps/(files|backup|containers)/(manifest|frontend|backend)/",
        r"packages/(app-sdk|manifest|theme|tooling|ui)/",
    ):
        prefix = re.match(pattern, path)
        if prefix:
            return prefix[0][:-1]
    if re.fullmatch(r"apps/(files|backup|containers)/((docs|review)/.+|[^/]+\.md)", path):
        return "documentation"
    if path in (
        "scripts/build/README.md",
        "scripts/build/jellyfin-inputs.json.bytes",
        "scripts/build/jellyfin-plan.mjs",
        "scripts/build/jellyfin-plan.test.mjs",
        "scripts/build/jellyfin-synthetic.json.bytes",
    ):
        return "tooling"
    if re.fullmatch(r"scripts/(core-[^/]+\.py|backup-restore-smoke(-test)?\.mjs)", path):
        return "tooling"
    if path == "scripts/core-upgrade-rehearsal.sh":
        return "tooling"
    raise ValueError("unclassified path: " + ascii(path))


def gaps_for(path, area, selected):
    if not selected and area not in ("documentation", "ci"):
        yield area + ":no-path-trigger"
    if area == "workspace" and path in ("go.work", "go.work.sum"):
        yield "workspace:all-go-modules-not-proven"
    shared = area == "packages/manifest" or path.startswith("core/backend/internal/manifest/")
    if shared and "storage-frontend.yml" not in selected:
        yield "manifest:shared-unit-not-proven"
    if area == "apps/containers/backend":
        yield "containers:backend-not-proven"
    if area == "core/backend" and "core-backend.yml" not in selected:
        yield "core:race-vet-trigger-gap"
    if area == "packages/manifest" and "core-backend.yml" not in selected:
        yield "manifest:go-contract-not-proven"
    if path.startswith(("core/backend/cmd/usecloud/", "core/backend/internal/events/",
                        "core/backend/internal/server/", "core/backend/internal/appmanager/groupreview/")):
        yield "core:compile-vet-only"
    if re.match(r"core/backend/internal/(registry|registrytest)/", path):
        yield "core:registry-suite-not-proven"
    if path.startswith("scripts/core-apt-registry-"):
        yield "core:apt-registry-fixture-not-proven"


def classify(paths, checks):
    require(paths and len(set(paths)) == len(paths), "empty or duplicate paths")
    areas, gaps, expected = set(), set(), set()
    for path in paths:
        require(path.isprintable() and not set(path.split("/")) & {"", ".", ".."}, "invalid path")
        area = category(path)
        areas.add(area)
        selected = {name for name, rule in checks.items()
                    if any(matches(p, path) for p in rule["paths"])}
        expected.update(selected)
        gaps.update(gaps_for(path, area, selected))
    if len(paths) > 300:
        gaps.add("path-filter:delivery-not-guaranteed")
    return {
        "path_count": len(paths), "areas": sorted(areas), "gaps": sorted(gaps),
        "checks": {f"{name}/{rule['job']}": "UNVERIFIED" if name in expected else "NOT_EXPECTED"
                   for name, rule in sorted(checks.items())},
    }


def verify(plan, evidence):
    # Input is an independent reviewer's export. A workflow rollup may hide skipped jobs.
    require(isinstance(evidence, list), "expected job evidence array")
    pending = {key for key, state in plan["checks"].items() if state == "UNVERIFIED"}
    seen = set()
    for row in evidence:
        fields = {"repository", "pr", "base", "head", "merge", "check", "event", "status",
                  "conclusion", "run_id", "attempt", "job_id"}
        require(isinstance(row, dict) and set(row) == fields, "wrong evidence schema")
        for key in ("repository", "pr", "base", "head", "merge"):
            require(type(row[key]) is type(plan[key]) and row[key] == plan[key], "wrong " + key)
        key = row["check"]
        require(isinstance(key, str) and key in pending, "duplicate or unexpected check")
        require(row["event"] == "pull_request" and row["status"] == "completed"
                and row["conclusion"] == "success", "job did not succeed")
        for field in ("run_id", "attempt", "job_id"):
            require(type(row[field]) is int and row[field] > 0, "invalid " + field)
            if field != "attempt":
                require((field, row[field]) not in seen, "reused " + field)
                seen.add((field, row[field]))
        pending.remove(key)
    require(not pending, "missing evidence for " + ", ".join(sorted(pending)))
    require(not plan["gaps"], "unresolved coverage gaps")
    return "MATCHED" if evidence else "NO_EXTERNAL_CHECKS"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--base", required=True)
    parser.add_argument("--head", required=True)
    parser.add_argument("--pr", type=int, required=True)
    parser.add_argument("--evidence", type=Path)
    args = parser.parse_args()
    require(args.pr > 0, "invalid PR")
    paths = changes(args.base, args.head)
    merge = git("rev-parse", "HEAD").decode().strip()
    # git show -s can still fetch missing blobs for merge rename detection.
    # Expand only the commit's direct parents, in their recorded order.
    parents = git("rev-parse", merge + "^@").decode().splitlines()
    require(parents == [args.base, args.head], "checkout does not match PR merge parents")
    plan = dict(repository="iamfromhe1l/useCloudOS", pr=args.pr, base=args.base,
                head=args.head, merge=merge, **classify(paths, load_checks()))
    if args.evidence:
        plan["evidence"] = verify(plan, read_json(args.evidence))
    output = json.dumps(plan, sort_keys=True, indent=2)
    print(output)
    if not args.evidence and os.getenv("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf8") as summary:
            print("### PR path plan · external results not checked\n", file=summary)
            print("~~~json", output, "~~~", sep="\n", file=summary)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, TypeError, KeyError, IndexError, OSError, subprocess.CalledProcessError) as error:
        sys.exit(f"Plan rejected: {error}")
