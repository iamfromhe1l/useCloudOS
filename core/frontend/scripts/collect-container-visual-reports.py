"""Collect original first-attempt screenshot comparisons from Playwright JSON."""

import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import subprocess


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def contained(path, root):
    resolved = path.resolve(strict=True)
    if not resolved.is_relative_to(root):
        raise ValueError(f"Unexpected attachment path: {path}")
    return resolved


def specs(suites):
    for suite in suites:
        yield from suite.get("specs", [])
        yield from specs(suite.get("suites", []))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--report", type=Path, required=True)
    parser.add_argument("--results", type=Path, required=True)
    parser.add_argument("--snapshots", type=Path, required=True)
    parser.add_argument("--environment", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=False)
    event_path = os.environ.get("GITHUB_EVENT_PATH")
    event = json.loads(Path(event_path).read_text()) if event_path else {}
    pr = event.get("pull_request", {})
    checkout = subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip()
    manifest = {
        "schema": 1,
        "checkout_sha": checkout,
        "head_sha": pr.get("head", {}).get("sha", checkout),
        "base_sha": pr.get("base", {}).get("sha", event.get("before")),
        "run_id": os.environ.get("GITHUB_RUN_ID"),
        "run_attempt": os.environ.get("GITHUB_RUN_ATTEMPT"),
        "job": os.environ.get("GITHUB_JOB"),
        "job_identity": ":".join(os.environ.get(key, "local") for key in
                                 ("GITHUB_RUN_ID", "GITHUB_RUN_ATTEMPT", "GITHUB_JOB")),
        "report_available": args.report.is_file(),
        "comparison_triplets": [],
        "incomplete_comparisons": [],
        "rendering_metadata": [],
    }

    def put_bytes(data, destination):
        target = args.output / destination
        target.parent.mkdir(parents=True, exist_ok=True)
        with target.open("xb") as stream:
            stream.write(data)
        return {"path": destination.as_posix(), "sha256": sha256(target),
                "size_bytes": target.stat().st_size}

    def copy_file(source, destination):
        return put_bytes(source.read_bytes(), destination)

    if args.environment.is_file():
        manifest["rendering_metadata"].append(
            copy_file(args.environment, Path("visual-reference-environment.txt"))
        )

    if args.report.is_file():
        data = json.loads(args.report.read_text())
        manifest["playwright_stats"] = data.get("stats")
        results = args.results.resolve()
        snapshots = args.snapshots.resolve()
        for spec in specs(data["suites"]):
            for test in spec["tests"]:
                first = next((r for r in test["results"] if r["retry"] == 0), None)
                if first is None:
                    continue
                attachments = first.get("attachments", [])
                for attachment in attachments:
                    if attachment["name"] != "visual-environment":
                        continue
                    name = Path("metadata") / (test["projectName"] + "-visual-environment.json")
                    if attachment.get("path"):
                        body = contained(Path(attachment["path"]), results).read_bytes()
                    else:
                        body = base64.b64decode(attachment["body"], validate=True)
                    json.loads(body)
                    manifest["rendering_metadata"].append(put_bytes(body, name))
                if first["status"] not in {"failed", "timedOut", "interrupted"}:
                    continue
                pngs = {a["name"]: a for a in attachments
                        if a.get("contentType") == "image/png" and a.get("path")}
                for name, actual in sorted(pngs.items()):
                    if not name.endswith("-actual.png"):
                        continue
                    stem = name.removesuffix("-actual.png")
                    expected = pngs.get(stem + "-expected.png")
                    diff = pngs.get(stem + "-diff.png")
                    if not expected or not diff:
                        manifest["incomplete_comparisons"].append({
                            "spec": spec["title"], "project": test["projectName"],
                            "actual": name, "expected_available": expected is not None,
                            "diff_available": diff is not None,
                        })
                        continue
                    actual_path = contained(Path(actual["path"]), results)
                    diff_path = contained(Path(diff["path"]), results)
                    expected_path = contained(Path(expected["path"]), snapshots)
                    # Playwright attaches the checked-in expected file; the output
                    # directory also holds its byte-identical comparison copy.
                    output_expected = contained(actual_path.with_name(stem + "-expected.png"), results)
                    if sha256(output_expected) != sha256(expected_path):
                        raise ValueError(f"Expected file mismatch: {name}")
                    directory = Path("test-results") / actual_path.parent.relative_to(results)
                    entry = {"spec": spec["title"], "project": test["projectName"], "retry": 0}
                    for kind, source in [("actual", actual_path), ("expected", output_expected), ("diff", diff_path)]:
                        entry[kind] = copy_file(source, directory / (stem + "-" + kind + ".png"))
                    manifest["comparison_triplets"].append(entry)

    (args.output / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print(f'Collected {len(manifest["comparison_triplets"])} unique first-attempt comparison triplets')


if __name__ == "__main__":
    main()
