#!/usr/bin/env python3
"""Offline comparison of two unsigned Core fixtures and a package-only copy of A."""

import argparse
import contextlib
import json
import os
from pathlib import Path
import runpy
import subprocess
import sys
import tarfile

HERE = Path(__file__).resolve().parent
beta = runpy.run_path(str(HERE / "core-beta.py"))
deployment = runpy.run_path(str(HERE / "core-deployment-check.py"))
results = runpy.run_path(str(HERE / "core-upgrade-results.py"))
open_root = deployment["layout"]["open_root"]
ERRORS = (OSError, ValueError, TypeError, KeyError, RecursionError, subprocess.SubprocessError,
          tarfile.TarError, deployment["layout"]["Refuse"], SystemExit)


class Parser(argparse.ArgumentParser):
    def error(self, message):
        super().error("missing, invalid or repeated option")


class Once(argparse.Action):
    def __call__(self, parser, args, value, option_string=None):
        if getattr(args, self.dest) is not None:
            parser.error("duplicate option")
        setattr(args, self.dest, value)


def bundle(path, expected):
    fd = open_root(path)
    try:
        # Keep the directory pinned for both manifest and archive verification.
        return beta["verify"](Path(f"/proc/self/fd/{fd}"), expected)
    finally:
        os.close(fd)


def unique(items):
    value = dict(items)
    if len(value) != len(items):
        raise ValueError("duplicate field")
    return value


def events(raw):
    # The rehearsal has serial subtests (no pause/cont events). A parent
    # stays active until every required descendant has finished.
    running = []
    passed = set()
    required = results["REQUIRED"]
    for index, line in enumerate(raw.decode().splitlines()):
        event = json.loads(line, object_pairs_hook=unique)
        action = event["Action"]
        if index == 0:
            if action != "start" or "Test" in event:
                raise ValueError("missing package start")
        elif action == "run":
            name = event["Test"]
            parent = name.rpartition("/")[0] if isinstance(name, str) else None
            if (name not in required or name in passed
                    or parent != (running[-1] if running else "")):
                raise ValueError("unexpected test or inactive parent")
            running.append(name)
        elif action == "pass":
            if "Test" in event:
                name = event["Test"]
                if not running or name != running[-1]:
                    raise ValueError("out-of-order pass")
                if any(t.startswith(name + "/") for t in required - passed):
                    raise ValueError("unfinished descendants")
                running.pop()
                passed.add(name)
            elif running or passed != required:
                raise ValueError("unfinished tests")
        elif action != "output":
            raise ValueError("unexpected action")
        yield event


def recovery(path, expected):
    # This evidence concerns the independent synthetic DB exercise only.
    parent, name = path.rsplit("/", 1)
    fd = open_root(parent)
    try:
        raw = beta["read"](name, 4 * beta["MIB"], parent=fd)
    finally:
        os.close(fd)
    if beta["digest"](raw) != expected:
        raise ValueError("receipt mismatch")
    with open(os.devnull, "w") as sink, contextlib.redirect_stdout(sink):
        results["check_upgrade"](events(raw))


def qualify(args):
    blockers = []
    report = dict(install_authorized=False, runtime_verified=False, blockers=blockers,
                  recovery="unknown", installed_copy="unknown", direction="unknown")
    if args.events is not None or args.events_sha256 is not None:
        try:
            if not args.events or not args.events_sha256:
                raise ValueError("missing evidence")
            recovery(args.events, args.events_sha256)
            report["recovery"] = "synthetic-rehearsal-log-pass"
            report["events_sha256"] = args.events_sha256
        except ERRORS:
            blockers.append("invalid-recovery-evidence")

    for role in ("installed", "candidate"):
        try:
            pin = getattr(args, role + "_sha256")
            info = bundle(getattr(args, role), pin)
            report[role] = dict(info, manifest_sha256=pin)
        except ERRORS:
            blockers.append(role + "-bundle-unconfirmed")
    if "installed" not in report or "candidate" not in report:
        return report

    a, b = report["installed"], report["candidate"]
    if a["architecture"] != args.architecture or b["architecture"] != args.architecture:
        blockers.append("architecture-mismatch")
    if args.package_state != "install ok installed":
        blockers.append("incomplete-package-state")
    if args.package_version != a["version"]:
        blockers.append("installed-version-mismatch")
    if (args.running_version, args.running_commit) != (a["version"], a["commit"]):
        blockers.append("running-claim-mismatch")

    profile = argparse.Namespace(version=a["version"], fixture_build_commit=a["commit"],
                                 binary_sha256=a["binary_sha256"], fixture_service=True,
                                 architecture=a["architecture"])
    try:
        deployment["compare_layout"](args.layout_root, profile)
        report["installed_copy"] = "matches"
    except ERRORS:
        blockers.append("installed-copy-unconfirmed")

    try:
        previous = (a["architecture"], args.package_state, a["version"])
        plan = beta["plan"](b, (args.architecture, previous, []))
        if "not-an-upgrade" not in plan["blockers"]:
            report["direction"] = "upgrade"
        else:
            reverse = (b["architecture"], args.package_state, b["version"])
            if "not-an-upgrade" not in beta["plan"](a, (args.architecture, reverse, []))["blockers"]:
                report["direction"] = "downgrade"
                blockers.append("downgrade")
            else:
                beta["run"]("dpkg", "--compare-versions", a["version"], "eq", b["version"])
                report["direction"] = "same-version"
                blockers.append("already-installed" if a["archive_sha256"] == b["archive_sha256"]
                                else "same-version-different-archive")
    except ERRORS:
        blockers.append("version-order-unconfirmed")
    return report


def main():
    parser = Parser(description=__doc__, allow_abbrev=False)
    for name in ("installed", "installed-sha256", "candidate", "candidate-sha256",
                 "layout-root", "architecture", "package-version", "package-state",
                 "running-version", "running-commit", "events", "events-sha256"):
        parser.add_argument("--" + name, action=Once, required=not name.startswith("events"))
    report = qualify(parser.parse_args())
    print(json.dumps(report, sort_keys=True))
    return 2 if report["blockers"] else 0


if __name__ == "__main__":
    sys.exit(main())
