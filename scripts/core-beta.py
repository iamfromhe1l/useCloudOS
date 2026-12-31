#!/usr/bin/env python3
"""Build, verify or plan an offline Core fixture. Never installs or starts it."""
import argparse
import datetime
from itertools import islice
import hashlib
import json
import os
from pathlib import Path
import platform
import re
import runpy
import stat
import subprocess
import sys
import tarfile
import tempfile

HERE = Path(__file__).resolve().parent
INSPECT = runpy.run_path(str(HERE / "core-deb-inspect.py"))
STAGE = INSPECT["stage"]
PACKAGE = STAGE["FIXTURE_PACKAGE"]
MIB = 1024 ** 2


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def run(*command, cwd=None, env=None, timeout=15):
    return subprocess.run(command, cwd=cwd, env=env, timeout=timeout, check=True,
                          stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                          stderr=subprocess.DEVNULL).stdout.decode().strip()


def encode(value):
    return (json.dumps(value, sort_keys=True, separators=(",", ":")) + "\n").encode()


def digest(data):
    return hashlib.sha256(data).hexdigest()


def read(path, limit, *, parent=None):
    fd = os.open(path, os.O_RDONLY | os.O_NONBLOCK | os.O_NOFOLLOW, dir_fd=parent)
    with os.fdopen(fd, "rb") as stream:
        info = os.fstat(fd)
        require(stat.S_ISREG(info.st_mode) and info.st_size <= limit, "invalid file")
        data = stream.read(limit + 1)
        require(len(data) <= limit, "input too large")
        return data


def metadata(arch, version, commit, binary, archive):
    require(arch in STAGE["ARCHITECTURES"] and STAGE["VERSION_RE"].fullmatch(version)
            and STAGE["COMMIT_RE"].fullmatch(commit)
            and all(re.fullmatch("[a-f0-9]{64}", x) for x in (binary, archive)),
            "invalid package metadata")
    return dict(architecture=arch, version=version, commit=commit, package=PACKAGE,
                binary_sha256=binary, archive_sha256=archive, target="debian-13",
                profile="systemd-fixture", optional_apps=[], signed=False)


def filename(info):
    return f"{PACKAGE}_{info['version']}_{info['architecture']}.deb"


def verify(folder, expected):
    raw = read(folder / "manifest.json", 4096)
    require(digest(raw) == expected, "manifest checksum mismatch")
    m = json.loads(raw)
    info = metadata(m["architecture"], m["version"], m["commit"],
                    m["binary_sha256"], m["archive_sha256"])
    run("dpkg", "--validate-version", info["version"])
    require(raw == encode(info), "unexpected manifest")
    name = filename(info)
    with os.scandir(folder) as entries:
        require({entry.name for entry in islice(entries, 3)} == {name, "manifest.json"},
                "unexpected bundle layout")
    args = argparse.Namespace(archive=folder / name, architecture=m["architecture"],
                              version=m["version"], fixture_service=True,
                              fixture_build_commit=m["commit"], binary_sha256=m["binary_sha256"])
    _, checksum = INSPECT["inspect_archive"](args)
    require(checksum == m["archive_sha256"], "package checksum mismatch")
    return info


def build(folder, version, arch):
    require(STAGE["VERSION_RE"].fullmatch(version), "invalid package version")
    require(not present(folder), "output exists")
    run("dpkg", "--validate-version", version)
    commit, epoch = run("git", "log", "-1", "--format=%H %ct", cwd=HERE).split()
    stamp = datetime.datetime.fromtimestamp(int(epoch), datetime.timezone.utc)
    values = dict(Version=version, Commit=commit, BuildTime=stamp.strftime("%Y-%m-%dT%H:%M:%SZ"))
    flags = "-buildid=" + "".join(f" -X usecloudos/backend/internal/buildinfo.{k}={v}"
                                     for k, v in values.items())
    env = dict(os.environ, GOOS="linux", GOARCH=arch, GOAMD64="v1", GOARM64="v8.0",
               CGO_ENABLED="0", GOENV="off", GOFLAGS="", GOTOOLCHAIN="local", GOWORK="off",
               GOPROXY="off", GONOPROXY="none", GOVCS="*:off", SOURCE_DATE_EPOCH="1",
               DPKG_DEB_THREADS_MAX="1", DPKG_DEB_COMPRESSOR_TYPE="xz")
    with tempfile.TemporaryDirectory(dir=folder.parent) as temp:
        root = Path(temp)
        source = root / "source.tar"
        run("git", "archive", "-o", source, commit, "core/backend", cwd=HERE.parent)
        with tarfile.open(source) as archive:
            archive.extractall(root, filter="data")
        binary = root / "cloud-core"
        run("go", "build", "-mod=readonly", "-buildvcs=false", "-trimpath", "-ldflags",
            flags, "-o", binary, "./cmd/cloud-core", cwd=root / "core/backend", env=env, timeout=600)
        staged = root / "out"
        run(sys.executable, HERE / "core-deb-stage.py", "--binary", binary, "--output", staged,
            "--version", version, "--architecture", arch, "--fixture-service",
            "--fixture-build-commit", commit, env=env, timeout=150)
        package, = staged.glob("*.deb")
        info = metadata(arch, version, commit, digest(read(binary, INSPECT["MAX_BINARY"])),
                        digest(read(package, INSPECT["MAX_ARCHIVE"])))
        raw = encode(info)
        (staged / "manifest.json").write_bytes(raw)
        verify(staged, digest(raw))
        folder.mkdir(mode=0o700)
        for file in staged.iterdir():
            os.link(file, folder / file.name)
        return dict(manifest_sha256=digest(raw), **info)


def port_busy(tables):
    busy = False
    for width, table in zip((8, 32), tables, strict=True):
        lines = table.splitlines()
        header = "sl local_address rem_address st tx_queue rx_queue tr tm->when retrnsmt uid timeout inode"
        require(table.endswith("\n") and lines[0].split() in (
            header.split(), header.replace("rem_", "remote_").split()), "socket inventory unavailable")
        endpoint = rf"[0-9A-F]{{{width}}}:[0-9A-F]{{4}}"
        for row in lines[1:]:
            fields = row.split()
            require(len(fields) >= 10 and re.fullmatch(r"[0-9]+:", fields[0])
                    and all(re.fullmatch(endpoint, value) for value in fields[1:3])
                    and re.fullmatch(r"0[1-9A-C]", fields[3])
                    and re.fullmatch(r"[0-9A-F]{8}:[0-9A-F]{8}", fields[4])
                    and re.fullmatch(r"[0-9A-F]{2}:[0-9A-F]{8}", fields[5])
                    and re.fullmatch(r"[0-9A-F]{8}", fields[6])
                    and all(re.fullmatch("[0-9]+", value) for value in fields[7:10]),
                    "socket inventory invalid")
            busy |= fields[3] == "0A" and fields[1].endswith(":1F90")
    return busy


def probe(root, relative, *, capacities=None, limit=None, state=False):
    """Walk fixed host paths. Never resolve through a symlink, even on replacement."""
    parts = Path(relative).parts
    flags = os.O_PATH | os.O_NOFOLLOW
    fd = os.open(root, flags | os.O_DIRECTORY)
    try:
        for index, part in enumerate(parts):
            last = index == len(parts) - 1
            if last and limit is not None:
                return read(part, limit, parent=fd)
            try:
                child = os.open(part, flags, dir_fd=fd)
            except FileNotFoundError:
                require(limit is None, "missing inventory")
                mode = 0
                break
            os.close(fd)
            fd = child
            mode = os.fstat(fd).st_mode
            if not last:
                require(stat.S_ISDIR(mode), "unexpected parent")
            elif state and stat.S_ISLNK(mode):
                target = os.readlink("", dir_fd=fd)
                require(target in ("private/usecloudos-core-fixture",
                                    "/var/lib/private/usecloudos-core-fixture"), "unexpected state link")
                return mode
            else:
                require(not stat.S_ISLNK(mode), "unexpected link")
        if capacities is not None:
            fs = os.statvfs(fd)
            require(not fs.f_flag & os.ST_RDONLY, "read-only destination")
            capacities.append(fs.f_bavail * fs.f_frsize)
        return mode
    finally:
        os.close(fd)


def destinations(root, installed, blockers):
    capacities = []
    for key in ("FIXTURE_BINARY", "FIXTURE_METADATA", "FIXTURE_UNIT"):
        mode = probe(root, STAGE[key], capacities=capacities)
        if installed and not stat.S_ISREG(mode):
            blockers.append("incomplete-install")
        if not installed and mode:
            blockers.append("unmanaged-files")
    mode = probe(root, "var/lib/usecloudos-core-fixture", capacities=capacities, state=True)
    require(not mode or stat.S_ISDIR(mode) or stat.S_ISLNK(mode), "unexpected state")
    if not installed and mode:
        blockers.append("existing-state")
    if stat.S_ISLNK(mode):
        # Walk the expected target independently, never through the observed link.
        try:
            private = probe(root, "var/lib/private/usecloudos-core-fixture", capacities=capacities)
        except PermissionError:
            private = 0
        if not stat.S_ISDIR(private):
            blockers.append("private-state-unconfirmed")
    if capacities and min(capacities) < INSPECT["MAX_BINARY"] + INSPECT["MAX_ARCHIVE"]:
        blockers.append("space-below-staging-reserve")


def present(path):
    try:
        path.lstat()
        return True
    except FileNotFoundError:
        return False


def observe(root, packages, machine):
    release = probe(root, "usr/lib/os-release", limit=16384).decode().splitlines()
    system = probe(root, "proc/1/comm", limit=128).strip()
    rows = {}
    for line in packages.splitlines():
        name, arch, state, version = line.split("|")
        if name in (PACKAGE, "systemd", "postgresql-17", STAGE["PACKAGE_NAME"]):
            require(name not in rows, "ambiguous package state")
            rows[name] = (arch, state, version)
    require("systemd" in rows, "systemd package missing")
    arch = rows["systemd"][0]
    blockers = []
    for key, value in (("ID", "debian"), ("VERSION_ID", "13")):
        matches = [line for line in release if line.startswith(key + "=")]
        if matches not in ([f"{key}={value}"], [f'{key}="{value}"']):
            blockers.append("not-debian-13")
            break
    if system != b"systemd" or not stat.S_ISDIR(probe(root, "run/systemd/system")):
        blockers.append("systemd-inactive")
    if {"x86_64": "amd64", "aarch64": "arm64"}.get(machine) != arch:
        blockers.append("kernel-architecture")
    for name in ("systemd", "postgresql-17"):
        if rows.get(name, ())[:2] != (arch, "install ok installed"):
            blockers.append(name + "-dependency")
    if STAGE["PACKAGE_NAME"] in rows or any(probe(root, p) for p in (
            "usr/local/bin/cloud-core", "usr/bin/cloud-core", "etc/cloud-core",
            "etc/systemd/system/cloud-core.service", "var/lib/usecloud",
            "etc/systemd/system/usecloudos-core-fixture.service",
            "etc/systemd/system/usecloudos-core-fixture.service.d")):
        blockers.append("existing-install-or-override")
    installed = rows.get(PACKAGE)
    destinations(root, installed, blockers)
    if installed and installed[:2] != (arch, "install ok installed"):
        blockers.append("package-state")
    net = f"proc/{os.getpid()}/net" if root == Path("/") else "proc/net"
    if port_busy([probe(root, f"{net}/{name}", limit=4 * MIB).decode() for name in ("tcp", "tcp6")]):
        blockers.append("port-8080-in-use")
    if not stat.S_ISREG(probe(root, "etc/usecloudos-core-fixture.env")):
        blockers.append("external-configuration-missing")
    return arch, installed, blockers


def plan(info, observed):
    arch, installed, errors = observed
    blockers = set(errors)
    if arch != info["architecture"]:
        blockers.add("package-architecture")
    action = "fresh"
    if installed:
        action = "upgrade"
        old = installed[2]
        require(STAGE["VERSION_RE"].fullmatch(old), "unexpected installed version")
        run("dpkg", "--validate-version", old)
        if subprocess.run(["dpkg", "--compare-versions", old, "lt", info["version"]],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                          timeout=5).returncode != 0:
            blockers.add("not-an-upgrade")
    return dict(candidate=action, blockers=sorted(blockers), dry_run=True,
                install_authorized=False, runtime_verified=False)


def main():
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    sub = parser.add_subparsers(dest="command", required=True)
    build_cmd = sub.add_parser("build", allow_abbrev=False)
    build_cmd.add_argument("folder", type=Path)
    build_cmd.add_argument("--version", required=True)
    build_cmd.add_argument("--architecture", choices=STAGE["ARCHITECTURES"], required=True)
    for action in ("verify", "preflight"):
        cmd = sub.add_parser(action, allow_abbrev=False)
        cmd.add_argument("folder", type=Path)
        cmd.add_argument("--manifest-sha256", required=True)
    args = parser.parse_args()
    if args.command == "build":
        report = build(args.folder.absolute(), args.version, args.architecture)
    else:
        report = verify(args.folder, args.manifest_sha256)
        if args.command == "preflight":
            packages = run("dpkg-query", "-W", "-f=${Package}|${Architecture}|${Status}|${Version}\\n")
            report = plan(report, observe(Path("/"), packages, platform.machine()))
    print(json.dumps(report, sort_keys=True))
    return 2 if report.get("blockers") else 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, subprocess.SubprocessError, tarfile.TarError, KeyError, TypeError,
            ValueError, RecursionError):
        sys.exit("Core rehearsal failed. Check offline tools, source cache, bundle integrity and host evidence.")
