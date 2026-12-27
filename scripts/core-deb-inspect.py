#!/usr/bin/env python3
"""Check a finished Core staging archive offline. No extraction or installation."""

import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import resource
import runpy
import signal
import stat
import subprocess
import sys
import tarfile
import tempfile

# Only load the trusted sibling tool, never Python or configuration from the archive.
stage = runpy.run_path(str(Path(__file__).with_name("core-deb-stage.py")))
MIB = 1024 * 1024
MAX_BINARY = 128 * MIB
MAX_ARCHIVE = MAX_BINARY + 2 * MIB
BLOCK = 512


def require(condition, message):
    if not condition:
        raise ValueError(message)


def snapshot(path, copy):
    # Both dpkg-deb passes and the envelope check see the same bounded input.
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    digest = hashlib.sha256()
    with os.fdopen(fd, "rb") as source:
        info = os.fstat(fd)
        require(stat.S_ISREG(info.st_mode) and 0 < info.st_size <= MAX_ARCHIVE,
                "expected a bounded regular archive")
        while chunk := source.read(64 * 1024):
            require(copy.tell() + len(chunk) <= info.st_size, "archive grew")
            digest.update(chunk)
            copy.write(chunk)
        require(copy.tell() == info.st_size, "truncated archive")
    copy.seek(0)
    require(copy.read(8) == b"!<arch>\n", "invalid ar signature")
    # dpkg-deb can ignore additional ar members. Only accept the stage profile.
    for prefix in (b"debian-binary", b"control.tar", b"data.tar"):
        header = copy.read(60)
        require(len(header) == 60 and header[58:] == b"`\n", "invalid ar header")
        name = header[:16].rstrip(b" ")
        length = header[48:58].rstrip(b" ")
        require(length.isdigit(), "invalid ar member size")
        size = int(length)
        if prefix == b"debian-binary":
            require(name == prefix and size == 4 and copy.read(4) == b"2.0\n",
                    "invalid Debian format")
        else:
            require(name in {prefix + ext for ext in (b"", b".gz", b".xz", b".zst")},
                    "unexpected ar member")
            require(0 < size <= info.st_size - copy.tell(), "invalid ar bounds")
            copy.seek(size, os.SEEK_CUR)
            if size % 2:
                require(copy.read(1) == b"\n", "invalid ar padding")
    require(copy.tell() == info.st_size, "unexpected trailing ar data")
    return digest.hexdigest()


def verify_tar(stream, files, args):
    # Inspect physical headers, including ones normally hidden by PAX/GNU
    # extension processing. Only the short canonical paths produced by stage.
    expected = {"./": (tarfile.DIRTYPE, 0o755, b"")}
    for name, contents in files.items():
        for parent in PurePosixPath(name).parents:
            if str(parent) != ".":
                expected["./" + str(parent) + "/"] = (tarfile.DIRTYPE, 0o755, b"")
        expected["./" + name] = (tarfile.REGTYPE, 0o755 if contents is None else 0o644, contents)
    while expected:
        header = stream.read(BLOCK)
        require(len(header) == BLOCK, "truncated tar header")
        member = tarfile.TarInfo.frombuf(header, "utf-8", "strict")
        raw = header[:100].rstrip(b"\0").decode("ascii")
        require(raw in expected and member.name == raw.rstrip("/") and not member.linkname,
                "duplicate or unexpected tar path")
        kind, mode, contents = expected.pop(raw)
        require(member.type == kind and member.mode == mode and member.uid == member.gid == 0,
                "unexpected tar type, mode or owner")
        if contents is None:
            require(64 <= member.size <= MAX_BINARY, "invalid binary size")
            first = stream.read(64)
            stage["validate_elf_header"](first, args.architecture)
            digest = hashlib.sha256(first)
            remaining = member.size - len(first)
            while remaining:
                chunk = stream.read(min(remaining, 64 * 1024))
                require(chunk, "truncated binary")
                digest.update(chunk)
                remaining -= len(chunk)
            require(digest.hexdigest() == args.binary_sha256, "binary SHA-256 mismatch")
        else:
            require(member.size == len(contents) and stream.read(member.size) == contents,
                    "unexpected contents: " + raw)
        padding = -member.size % BLOCK
        require(stream.read(padding) == bytes(padding), "invalid tar padding")
    tail = stream.read(MIB + 1)
    require(2 * BLOCK <= len(tail) <= MIB and len(tail) % BLOCK == 0 and not any(tail),
            "extra member or invalid tar end")


def run_decoder(command, archive, stream, limit, timeout=60):
    def limits():
        resource.setrlimit(resource.RLIMIT_FSIZE, (limit, limit))
        resource.setrlimit(resource.RLIMIT_AS, (512 * MIB, 512 * MIB))

    process = subprocess.Popen(
        command, stdin=archive, stdout=stream, stderr=subprocess.DEVNULL,
        env={"PATH": "/usr/bin:/bin", "LC_ALL": "C"},
        start_new_session=True, preexec_fn=limits,
    )
    try:
        status = process.wait(timeout=timeout)
    except subprocess.TimeoutExpired:
        # The unreaped session leader pins the group ID. Kill the whole
        # decoder group before reaping it, including helpers holding stdout.
        try:
            os.killpg(process.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        process.wait(timeout=3)
        raise
    if status:
        raise subprocess.CalledProcessError(status, command)


def check_part(archive, option, files, args, limit):
    archive.seek(0)
    with tempfile.TemporaryFile() as stream:
        run_decoder(["/usr/bin/dpkg-deb", option, "-"], archive, stream, limit)
        stream.seek(0)
        verify_tar(stream, files, args)


def archive_profile(args):
    stage["validate_version"](args.version)
    require(re.fullmatch("[0-9a-f]{64}", args.binary_sha256), "invalid binary SHA-256")
    commit = args.fixture_build_commit
    package = stage["PACKAGE_NAME"]
    description = "disposable cloud-core staging artifact for local inspection only"
    files = {"usr/bin/cloud-core": None}
    if args.fixture_service:
        package = stage["FIXTURE_PACKAGE"]
        description = "disposable cloud-core systemd fixture"
        files = {stage["FIXTURE_BINARY"]: None,
                 stage["FIXTURE_UNIT"]: stage["FIXTURE_UNIT_CONTENT"].encode()}
    if commit is not None:
        require(args.fixture_service, "commit requires fixture service")
        stage["validate_commit"](commit)
        metadata = json.dumps({"commit": commit, "version": args.version},
                              sort_keys=True, separators=(",", ":"))
        files[stage["FIXTURE_METADATA"]] = (metadata + "\n").encode()
    control = stage["CONTROL_TEMPLATE"].format(package=package, version=args.version,
                                               architecture=args.architecture, description=description)
    return package, control, files


def inspect_archive(args):
    """Return metadata and digest of exactly the snapshot checked by both decoders."""
    package, control, files = archive_profile(args)
    with tempfile.TemporaryFile() as archive:
        archive_sha256 = snapshot(args.archive, archive)
        check_part(archive, "--ctrl-tarfile", {"control": control.encode()}, args, MIB)
        check_part(archive, "--fsys-tarfile", files, args, MAX_BINARY + MIB)
    return dict(package=package, version=args.version, architecture=args.architecture,
                manifest_commit=args.fixture_build_commit, binary_sha256=args.binary_sha256,
                signature_checked=False), archive_sha256


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive")
    parser.add_argument("--architecture", required=True, choices=stage["ARCHITECTURES"])
    parser.add_argument("--version", required=True)
    parser.add_argument("--binary-sha256", required=True)
    parser.add_argument("--fixture-service", action="store_true")
    parser.add_argument("--fixture-build-commit")
    args = parser.parse_args()
    report, _ = inspect_archive(args)
    print(json.dumps(report, sort_keys=True))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, subprocess.SubprocessError, tarfile.HeaderError) as error:
        sys.exit("inspection failed: " + str(error))
