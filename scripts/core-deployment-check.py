#!/usr/bin/env python3
"""Compare offline Core service fixture evidence. Never authorizes deployment."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import runpy
import stat
import subprocess
import sys
import tarfile

HERE = Path(__file__).resolve().parent
inspector = runpy.run_path(str(HERE / "core-deb-inspect.py"))
layout = runpy.run_path(str(HERE / "core-deb-layout-check.py"))
stage = inspector["stage"]
require = inspector["require"]


def compare_file(parent, name, content, binary_sha256):
    binary = content is None
    before = os.stat(name, dir_fd=parent, follow_symlinks=False)
    require(stat.S_ISREG(before.st_mode) and before.st_nlink == 1, "expected single regular file")
    require(stat.S_IMODE(before.st_mode) == (0o755 if binary else 0o644), "unexpected mode")
    limit = inspector["MAX_BINARY"] if binary else len(content)
    require(0 < before.st_size <= limit, "unexpected file size")
    flags = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK
    with os.fdopen(os.open(name, flags, dir_fd=parent), "rb") as source:
        require(os.path.samestat(before, os.fstat(source.fileno())), "file replaced")
        if binary:
            digest = hashlib.sha256()
            remaining = before.st_size
            while remaining:
                chunk = source.read(min(65536, remaining))
                require(chunk, "short binary")
                digest.update(chunk)
                remaining -= len(chunk)
            require(not source.read(1) and digest.hexdigest() == binary_sha256,
                    "installed binary differs")
        else:
            require(source.read(limit + 1) == content, "unit or package manifest differs")


def compare_directory(fd, expected, binary_sha256):
    # Only descend the finite staging profile, never walk arbitrary operator data.
    with os.scandir(fd) as entries:
        for entry in entries:
            require(entry.name in expected, "extra layout entry")
    for name, content in expected.items():
        if isinstance(content, dict):
            child = os.open(name, layout["DIR_FLAGS"], dir_fd=fd)
            try:
                require(stat.S_IMODE(os.fstat(child).st_mode) == 0o755, "unexpected directory mode")
                compare_directory(child, content, binary_sha256)
            finally:
                os.close(child)
        else:
            compare_file(fd, name, content, binary_sha256)


def compare_layout(root, installed):
    # A package-only copy supplied by the operator, never a live installation root.
    _, _, files = inspector["archive_profile"](installed)
    tree = {}
    for path, content in files.items():
        *parents, name = path.split("/")
        node = tree
        for parent in parents:
            node = node.setdefault(parent, {})
        node[name] = content
    fd = layout["open_root"](root)
    try:
        compare_directory(fd, tree, installed.binary_sha256)
    finally:
        os.close(fd)


def inspect(args, role):
    profile = argparse.Namespace(
        archive=getattr(args, role + "_archive"), architecture=args.architecture,
        version=getattr(args, role + "_version"), fixture_service=True,
        fixture_build_commit=getattr(args, role + "_commit"),
        binary_sha256=getattr(args, role + "_binary_sha256"),
    )
    report, digest = inspector["inspect_archive"](profile)
    return profile, dict(report, archive_sha256=digest)


def main():
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument("--layout-root", required=True, help="absolute package-only fixture copy")
    parser.add_argument("--architecture", required=True, choices=stage["ARCHITECTURES"])
    for role in ("running", "installed", "candidate"):
        parser.add_argument(f"--{role}-version", required=True)
        parser.add_argument(f"--{role}-commit", required=True)
        if role != "running":
            parser.add_argument(f"--{role}-archive", required=True)
            parser.add_argument(f"--{role}-binary-sha256", required=True)
    args = parser.parse_args()
    for role in ("running", "installed", "candidate"):
        if not (stage["VERSION_RE"].fullmatch(getattr(args, role + "_version"))
                and stage["COMMIT_RE"].fullmatch(getattr(args, role + "_commit"))):
            sys.exit(f"invalid {role} identity")

    phase = "installed archive"
    try:
        installed, previous = inspect(args, "installed")
        phase = "candidate archive"
        _, candidate = inspect(args, "candidate")
        phase = "installed package layout"
        compare_layout(args.layout_root, installed)
    except ValueError as exc:
        # Only layout checks use fixed diagnostic strings. Do not print archive data.
        if phase == "installed package layout":
            sys.exit(f"cannot confirm {phase}: {exc}")
        sys.exit(f"cannot confirm {phase}")
    except (OSError, subprocess.SubprocessError, tarfile.HeaderError,
            layout["Refuse"], SystemExit):
        sys.exit(f"cannot confirm {phase}")

    running = (args.running_version, args.running_commit)
    current = (installed.version, installed.fixture_build_commit)
    target = (args.candidate_version, args.candidate_commit)
    conflicts = []
    if running != current:
        conflicts.append("RUNNING_INSTALLED_MISMATCH")
    if current == target:
        if previous["binary_sha256"] != candidate["binary_sha256"]:
            conflicts.append("SAME_BUILD_DIFFERENT_BINARY")
        else:
            conflicts.append("ALREADY_INSTALLED")
    elif current[0] == target[0]:
        conflicts.append("VERSION_IDENTITY_CONFLICT")

    print(json.dumps({
        "same_binary_bytes": previous["binary_sha256"] == candidate["binary_sha256"],
        "running_claim": {"version": running[0], "commit": running[1]},
        "installed_archive": previous, "candidate_archive": candidate,
        "package_copy_matches_installed_archive": True,
        "conflicts": conflicts,
        "unverified": ["channel trust", "running process", "deployment and overrides",
                       "upgrade direction", "schema and app compatibility",
                       "database and application backup", "tested recovery"],
        "installation_authorized": False,
    }, sort_keys=True))
    return 1 if conflicts else 0


if __name__ == "__main__":
    sys.exit(main())
