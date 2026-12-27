#!/usr/bin/env python3
"""Offline CLI tests. Synthetic ELF bytes are never run."""

import fcntl
import hashlib
import io
import json
from pathlib import Path
import runpy
import struct
import subprocess
import sys
import tarfile
import tempfile
import time
import unittest

HERE = Path(__file__).resolve().parent
STAGE = HERE / "core-deb-stage.py"
INSPECT = HERE / "core-deb-inspect.py"
ELF = runpy.run_path(str(HERE / "core-deb-stage-test.py"))["make_elf64"]() + b"payload"
COMMIT = "a" * 40
VERSION = "1.0~qa1"
FIXTURE = ["--fixture-service", "--fixture-build-commit", COMMIT]


def sha(data):
    return hashlib.sha256(data).hexdigest()


def member(name, data):
    header = f"{name:<16}{0:<12}{0:<6}{0:<6}{100644:<8}{len(data):<10}`\n"
    return header.encode() + data + (b"\n" if len(data) % 2 else b"")


def archive(control, data):
    return (b"!<arch>\n" + member("debian-binary", b"2.0\n") +
            member("control.tar", control) + member("data.tar", data))


def extra(path, kind=tarfile.REGTYPE):
    entry = tarfile.TarInfo(path)
    entry.type = kind
    return entry.tobuf()


def change(data, path, **values):
    with tarfile.open(fileobj=io.BytesIO(data)) as tar:
        entry = tar.getmember(path)
        for key, value in values.items():
            setattr(entry, key, value)
        return data[:entry.offset] + entry.tobuf() + data[entry.offset + 512:]


class InspectTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)

    def stage(self, profile, arch="amd64"):
        binary = self.root / "synthetic"
        payload = bytearray(ELF)
        if arch == "arm64":
            struct.pack_into("<H", payload, 18, 183)
        binary.write_bytes(payload)
        binary.chmod(0o755)
        out = self.root / ("out" + str(len(profile)) + arch)
        subprocess.run([sys.executable, STAGE, "--binary", binary, "--output", out,
                        "--version", VERSION, "--architecture", arch, *profile],
                       check=True, timeout=30)
        return next(out.glob("*.deb")), sha(payload)

    def inspect(self, path, profile=FIXTURE, arch="amd64", version=VERSION,
                digest=sha(ELF), valid=False):
        result = subprocess.run([sys.executable, INSPECT, path, "--architecture", arch,
                                 "--version", version, "--binary-sha256", digest, *profile],
                                capture_output=True, text=True, timeout=30)
        if valid:
            self.assertEqual(result.returncode, 0, result.stderr)
            return json.loads(result.stdout)
        self.assertNotEqual(result.returncode, 0)
        self.assertNotIn("Traceback", result.stderr)
        self.assertEqual(result.stdout, "")

    def test_timeout_releases_descendant_output(self):
        # Only the synthetic child holds a process-owned lock on the output.
        # Killing the immediate parent alone leaves that lock in place.
        helper = """
import fcntl, os, signal, time
if os.fork() == 0:
    signal.signal(signal.SIGTERM, signal.SIG_IGN)
    fcntl.lockf(1, fcntl.LOCK_EX)
    os.write(1, b"locked")
time.sleep(12)
"""
        run_decoder = runpy.run_path(str(INSPECT))["run_decoder"]
        with tempfile.TemporaryFile() as output:
            started = time.monotonic()
            with self.assertRaises(subprocess.TimeoutExpired):
                run_decoder([sys.executable, "-c", helper], subprocess.DEVNULL,
                            output, 1024, timeout=1)
            self.assertLess(time.monotonic() - started, 5)
            output.seek(0)
            self.assertEqual(output.read(), b"locked")
            output.seek(0)
            deadline = time.monotonic() + 2
            while True:
                try:
                    fcntl.lockf(output, fcntl.LOCK_EX | fcntl.LOCK_NB)
                    break
                except BlockingIOError:
                    if time.monotonic() >= deadline:
                        self.fail("decoder descendant retained the output lock")
                    time.sleep(0.01)

    def test_finished_profiles(self):
        for arch in ("amd64", "arm64"):
            for profile in ([], ["--fixture-service"], FIXTURE):
                path, digest = self.stage(profile, arch)
                result = self.inspect(path, profile, arch, digest=digest, valid=True)
                self.assertEqual(result["manifest_commit"], COMMIT if profile == FIXTURE else None)
                self.assertEqual(result["binary_sha256"], digest)
                self.assertFalse(result["signature_checked"])

    def test_identity(self):
        path, _ = self.stage(FIXTURE)
        self.inspect(path, version="1.0")
        self.inspect(path, arch="arm64")
        self.inspect(path, digest="b" * 64)
        self.inspect(path, digest="invalid")
        self.inspect(path, profile=[])
        self.inspect(path, profile=["--fixture-service"])
        self.inspect(path, profile=FIXTURE[:-1] + ["c" * 40])
        link = self.root / "link"
        link.symlink_to(path)
        self.inspect(link)
        plain, _ = self.stage(["--fixture-service"])
        self.inspect(plain)

    def test_archive_contract(self):
        path, _ = self.stage(FIXTURE)
        control, data = [subprocess.check_output(["dpkg-deb", flag, path], timeout=30)
                         for flag in ("--ctrl-tarfile", "--fsys-tarfile")]
        # Positive control for the same uncompressed envelope as the mutations.
        path.write_bytes(archive(control, data))
        self.inspect(path, valid=True)
        binary = "./usr/lib/usecloudos-core-fixture/cloud-core"
        unit = "./usr/lib/systemd/system/usecloudos-core-fixture.service"
        for label, blob in {
            "truncated": archive(control, data)[:-1],
            "extra ar": archive(control, data) + member("extra", b"1"),
            "postinst": archive(extra("./postinst") + control, data),
            "operator state": archive(control, extra("./etc/fixture.env") + data),
            "duplicate": archive(control, extra(binary) + data),
            "absolute": archive(control, change(data, binary, name="/usr/bin/cloud-core")),
            "parent": archive(control, change(data, binary, name="./usr/../cloud-core")),
            "symlink": archive(control, change(data, binary, type=tarfile.SYMTYPE)),
            "hardlink": archive(control, change(data, unit, type=tarfile.LNKTYPE)),
            "mode": archive(control, change(data, binary, mode=0o4755)),
            "owner": archive(control, change(data, binary, uid=42)),
            "unit": archive(control, data.replace(b"DynamicUser=yes", b"DynamicUser=no ")),
            "manifest": archive(control, data.replace(COMMIT.encode(), b"b" * 40)),
            "control": archive(control.replace(b"Package:", b"Replace:"), data),
            "control overflow": archive(control + bytes(1024 * 1024), data),
            "trailing tar": archive(control, data + extra("./unexpected")),
            "binary": archive(control, data.replace(ELF, ELF[:-1] + b"!")),
        }.items():
            with self.subTest(label=label):
                path.write_bytes(blob)
                self.inspect(path)
        wrong = ELF[:18] + struct.pack("<H", 183) + ELF[20:]
        path.write_bytes(archive(control, data.replace(ELF, wrong)))
        self.inspect(path, digest=sha(wrong))


if __name__ == "__main__":
    unittest.main()
