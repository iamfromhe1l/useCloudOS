#!/usr/bin/env python3
"""Offline staging utility for Debian 13 amd64/arm64 cloud-core inspection .deb.

Inspection-only first slice: validates a prebuilt cloud-core binary and
stages a minimal package containing /usr/bin/cloud-core plus a control file.
An opt-in package variant is for fresh disposable systemd guests only.
Not an installer and not a production release tool.
"""

import argparse
import json
import os
import re
import shutil
import stat
import struct
import subprocess
import sys
import tempfile

PACKAGE_NAME = "usecloudos-core-stage"
FIXTURE_PACKAGE = "usecloudos-core-systemd-fixture"
FIXTURE_BINARY = "usr/lib/usecloudos-core-fixture/cloud-core"
FIXTURE_METADATA = "usr/lib/usecloudos-core-fixture/package-build.json"
FIXTURE_UNIT = "usr/lib/systemd/system/usecloudos-core-fixture.service"
ARCHITECTURES = {"amd64": 62, "arm64": 183}
FIXTURE_UNIT_CONTENT = """\
[Unit]
Description=Disposable useCloudOS Core package fixture
After=network.target

[Service]
Type=simple
DynamicUser=yes
NoNewPrivileges=yes
StateDirectory=usecloudos-core-fixture
RuntimeDirectory=usecloudos-core-fixture
UMask=0077
Environment=CLOUD_CORE_ADDR=127.0.0.1:8080
Environment=CLOUD_CORE_APP_ROOT=/var/lib/usecloudos-core-fixture/apps
Environment=CLOUD_CORE_DATA_ROOT=/var/lib/usecloudos-core-fixture/data
Environment=CLOUD_CORE_CATALOG_ROOT=/var/lib/usecloudos-core-fixture/catalog
Environment=CLOUD_CORE_SHARED_ROOT=/var/lib/usecloudos-core-fixture/shared
Environment=CLOUD_CORE_SOCKET_ROOT=/run/usecloudos-core-fixture/apps
Environment=CLOUD_CORE_UNIT_ROOT=/var/lib/usecloudos-core-fixture/units
EnvironmentFile=/etc/usecloudos-core-fixture.env
ExecStart=/usr/lib/usecloudos-core-fixture/cloud-core
"""
VERSION_RE = re.compile(r"^[0-9][0-9A-Za-z.+~\-]{0,63}$")
COMMIT_RE = re.compile(r"^[0-9a-f]{40}$")

CONTROL_TEMPLATE = """\
Package: {package}
Version: {version}
Architecture: {architecture}
Maintainer: local staging <none>
Description: {description}
 For disposable test environments only. Not a signed release artifact.
 No maintainer scripts, configuration or operator data are shipped.
"""


def fail(message):
    sys.stderr.write("error: %s\n" % message)
    sys.exit(1)


def validated_header(source, architecture):
    mode = os.fstat(source.fileno()).st_mode
    if not stat.S_ISREG(mode) or not mode & 0o111:
        fail("binary must be a regular executable file")
    return validate_elf_header(source.read(64), architecture)


def validate_elf_header(header, architecture):
    if len(header) != 64 or header[:7] != b"\x7fELF\x02\x01\x01":
        fail("binary must be little-endian ELF64")
    kind, machine, version = struct.unpack_from("<HHI", header, 16)
    if kind not in (2, 3) or version != 1:
        fail("binary must be an ELF64 executable or PIE")
    if machine != ARCHITECTURES[architecture]:
        fail("binary e_machine does not match declared --architecture %s"
             % architecture)
    if struct.unpack_from("<H", header, 52)[0] != 64:
        fail("invalid ELF64 header size")
    return header


def validate_version(version):
    if not VERSION_RE.fullmatch(version):
        fail(
            "invalid version %r: must start with a digit and contain only "
            "digits, letters, '.', '+', '~', '-' (no epoch, path "
            "separators, whitespace or control characters)" % version
        )


def validate_commit(commit):
    if not COMMIT_RE.fullmatch(commit):
        fail("invalid fixture build commit: expected 40 lower-case hexadecimal characters")


def validate_output(output):
    if os.path.lexists(output):
        fail("output path already exists, refusing to overwrite: %s" % output)
    parent = os.path.dirname(os.path.abspath(output)) or "."
    if not os.path.isdir(parent):
        fail("parent directory does not exist: %s" % parent)


def main(argv):
    parser = argparse.ArgumentParser(
        description="Stage a minimal inspection-only .deb for cloud-core (Debian 13 amd64/arm64)."
    )
    parser.add_argument("--binary", required=True, help="path to prebuilt cloud-core ELF binary")
    parser.add_argument("--version", required=True, help="Debian package version")
    parser.add_argument("--output", required=True, help="new output directory for the .deb")
    parser.add_argument("--architecture", default="amd64",
                        choices=["amd64", "arm64"],
                        help="declared package architecture; must match the "
                             "binary's ELF e_machine (default: amd64)")
    parser.add_argument("--fixture-service", action="store_true",
                        help="include a non-enabled unit for a disposable Debian guest")
    parser.add_argument("--fixture-build-commit",
                        help="opt-in: record the build commit in an informational "
                             "package-build.json next to the fixture binary; only "
                             "valid with --fixture-service. The calling build must "
                             "have embedded the same version and commit into the "
                             "binary. This file is metadata only, not verification, "
                             "trust, deployment or validity proof.")
    args = parser.parse_args(argv)

    validate_version(args.version)
    if args.fixture_build_commit is not None:
        if not args.fixture_service:
            fail("--fixture-build-commit requires --fixture-service")
        validate_commit(args.fixture_build_commit)
    output = os.path.abspath(args.output)
    validate_output(output)
    dpkg_deb = shutil.which("dpkg-deb")
    if dpkg_deb is None:
        fail("dpkg-deb not found in PATH")
    try:
        # Validate and copy from the same descriptor; never follow a final
        # component symlink or block opening a FIFO.
        fd = os.open(args.binary, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(fd, "rb") as source:
            build(source, validated_header(source, args.architecture), args.version,
                  output, dpkg_deb, args.fixture_service, args.fixture_build_commit,
                  args.architecture)
    except (OSError, subprocess.SubprocessError):
        fail("cannot stage package; check input and output permissions")

    return 0


def build(source, header, version, output, dpkg_deb, fixture_service, build_commit,
          architecture):
    package = FIXTURE_PACKAGE if fixture_service else PACKAGE_NAME
    description = ("disposable cloud-core systemd fixture" if fixture_service
                   else "disposable cloud-core staging artifact for local inspection only")
    parent = os.path.dirname(output)
    with tempfile.TemporaryDirectory(prefix=".core-deb-stage-", dir=parent) as tmp:
        tree = os.path.join(tmp, "pkg")
        binary_relative = FIXTURE_BINARY if fixture_service else "usr/bin/cloud-core"
        target = os.path.join(tree, binary_relative)
        bindir = os.path.dirname(target)
        control_dir = os.path.join(tree, "DEBIAN")
        os.makedirs(bindir)
        os.mkdir(control_dir, 0o755)
        with open(target, "xb") as binary:
            binary.write(header)
            shutil.copyfileobj(source, binary)
        os.chmod(target, 0o755)
        control = os.path.join(control_dir, "control")
        with open(control, "x", encoding="utf-8") as file:
            file.write(CONTROL_TEMPLATE.format(package=package, version=version,
                                               description=description,
                                               architecture=architecture))
        os.chmod(control, 0o644)
        if fixture_service:
            unit = os.path.join(tree, FIXTURE_UNIT)
            os.makedirs(os.path.dirname(unit), exist_ok=True)
            with open(unit, "x", encoding="utf-8") as file:
                file.write(FIXTURE_UNIT_CONTENT)
            os.chmod(unit, 0o644)
            if build_commit is not None:
                # Informational metadata only; not verification, trust,
                # deployment or validity proof.
                metadata = os.path.join(tree, FIXTURE_METADATA)
                payload = json.dumps({"commit": build_commit, "version": version},
                                     sort_keys=True, separators=(",", ":")) + "\n"
                with open(metadata, "x", encoding="utf-8") as file:
                    file.write(payload)
                os.chmod(metadata, 0o644)
        for directory, _, _ in os.walk(tree):
            os.chmod(directory, 0o755)
        archive = os.path.join(tmp, "inspection.deb")
        subprocess.run(
            [dpkg_deb, "--root-owner-group", "--build", tree, archive],
            check=True,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            timeout=120,
        )
        name = f"{package}_{version}_{architecture}.deb"
        os.mkdir(output, 0o700)
        try:
            os.link(archive, os.path.join(output, name))
        except OSError:
            try:
                os.rmdir(output)
            except OSError:
                pass
            raise


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
