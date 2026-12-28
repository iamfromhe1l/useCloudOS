#!/usr/bin/env python3
"""Exercise the operator CLI with synthetic archives and package-only trees."""

import io
import json
import os
from pathlib import Path
import runpy
import subprocess
import sys
import tarfile
import tempfile
import unittest

HERE = Path(__file__).resolve().parent
CLI = HERE / "core-deployment-check.py"
fixtures = runpy.run_path(str(HERE / "core-deb-inspect-test.py"))
sha = fixtures["sha"]
ELF = fixtures["ELF"]
stage = runpy.run_path(str(HERE / "core-deb-stage.py"))
BINARY = stage["FIXTURE_BINARY"]
UNIT = stage["FIXTURE_UNIT"]
MANIFEST = stage["FIXTURE_METADATA"]


def tar(files):
    stream = io.BytesIO()
    with tarfile.open(fileobj=stream, mode="w", format=tarfile.USTAR_FORMAT) as output:
        directories = {parent for path in files for parent in Path(path).parents}
        for directory in sorted(directories):
            member = tarfile.TarInfo("." if directory == Path(".") else "./" + str(directory))
            member.type = tarfile.DIRTYPE
            member.mode = 0o755
            output.addfile(member)
        for path, content in files.items():
            member = tarfile.TarInfo("./" + path)
            member.mode = 0o755 if path == BINARY else 0o644
            member.size = len(content)
            output.addfile(member, io.BytesIO(content))
    return stream.getvalue()


class EvidenceTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.tree = self.root / "package-copy"
        self.args = {"layout-root": self.tree, "architecture": "amd64",
                     "running-version": "2.0", "running-commit": "a" * 40}
        files = self.package("installed", "2.0", "a" * 40, ELF)
        for name, data in files.items():
            path = self.tree / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
            path.chmod(0o755 if name == BINARY else 0o644)
        for directory in self.tree.rglob("*"):
            if directory.is_dir():
                directory.chmod(0o755)
        self.package("candidate", "1.0", "b" * 40, ELF + b"B")

    def package(self, role, version, commit, binary):
        record = json.dumps({"commit": commit, "version": version}, separators=(",", ":"))
        files = {BINARY: binary, UNIT: stage["FIXTURE_UNIT_CONTENT"].encode(),
                 MANIFEST: (record + "\n").encode()}
        control = stage["CONTROL_TEMPLATE"].format(
            package=stage["FIXTURE_PACKAGE"], version=version, architecture="amd64",
            description="disposable cloud-core systemd fixture")
        path = self.root / (role + ".deb")
        path.write_bytes(fixtures["archive"](tar({"control": control.encode()}), tar(files)))
        for key, value in (("version", version), ("commit", commit), ("archive", path),
                           ("binary-sha256", sha(binary))):
            self.args[role + "-" + key] = value
        return files

    def check(self, *, conflict=None, refused=None, **changes):
        command = [sys.executable, "-I", str(CLI)]
        for key, value in {**self.args, **changes}.items():
            command.extend(["--" + key, str(value)])
        result = subprocess.run(command, capture_output=True, text=True, timeout=15)
        self.assertNotIn("Traceback", result.stderr)
        if refused:
            self.assertNotEqual(result.returncode, 0)
            self.assertIn(refused, result.stderr)
            self.assertEqual(result.stdout, "")
            return
        self.assertEqual(result.returncode, int(bool(conflict)), result.stderr)
        report = json.loads(result.stdout)
        self.assertEqual(report["conflicts"], [conflict] if conflict else [])
        self.assertFalse(report["installation_authorized"])
        self.assertIn("tested recovery", report["unverified"])
        return report

    def test_distinct_archives_are_evidence_only_even_for_an_older_version(self):
        before = {p: p.read_bytes() for p in self.root.rglob("*") if p.is_file()}
        report = self.check()
        self.assertEqual(report, self.check())
        self.assertEqual(before, {p: p.read_bytes() for p in self.root.rglob("*") if p.is_file()})
        for role in ("installed", "candidate"):
            metadata = report[role + "_archive"]
            self.assertEqual(metadata["archive_sha256"], sha(before[self.args[role + "-archive"]]))
            self.assertFalse(metadata["signature_checked"])
        self.assertTrue(report["package_copy_matches_installed_archive"])

    def test_changed_archive_with_same_binary_has_distinct_snapshot_digest(self):
        initial = self.check()
        path = self.args["candidate-archive"]
        envelope = bytearray(path.read_bytes())
        # ar member modification time is not the package version or binary.
        envelope[24] = ord("1")
        path.write_bytes(envelope)
        changed = self.check()
        self.assertNotEqual(initial["candidate_archive"]["archive_sha256"],
                            changed["candidate_archive"]["archive_sha256"])
        self.assertEqual(changed["candidate_archive"]["archive_sha256"], sha(envelope))

    def test_identity_and_version_conflicts(self):
        self.check(conflict="RUNNING_INSTALLED_MISMATCH", **{"running-commit": "c" * 40})
        self.package("candidate", "2.0", "c" * 40, ELF)
        self.assertTrue(self.check(conflict="VERSION_IDENTITY_CONFLICT")["same_binary_bytes"])
        self.package("candidate", "2.0", "a" * 40, ELF + b"x")
        self.check(conflict="SAME_BUILD_DIFFERENT_BINARY")
        self.package("candidate", "2.0", "a" * 40, ELF)
        self.check(conflict="ALREADY_INSTALLED")

    def test_unknown_identity_and_wrong_input(self):
        for key, value in (("running-version", "dev"), ("candidate-commit", "A" * 40),
                           ("installed-commit", "a" * 7)):
            self.check(refused="identity", **{key: value})
        self.check(refused="installed archive", architecture="arm64")
        for role in ("installed", "candidate"):
            for field, value in (("archive", self.root / "absent"), ("commit", "c" * 40),
                                 ("version", "3.0"), ("binary-sha256", "0" * 64)):
                self.check(refused=role + " archive", **{role + "-" + field: value})

    def test_wrong_layout(self):
        for name in (BINARY, UNIT, MANIFEST):
            path = self.tree / name
            data = path.read_bytes()
            path.write_bytes(data + b"x")
            self.check(refused="layout")
            path.write_bytes(data)
        (self.tree / BINARY).chmod(0o644)
        self.check(refused="layout")
        (self.tree / BINARY).chmod(0o755)
        (self.tree / UNIT).unlink()
        self.check(refused="layout")

    def test_unexpected_paths_links_and_special_files(self):
        extra = self.tree / "etc"
        extra.mkdir()
        self.check(refused="layout")
        extra.rmdir()
        link = self.root / "alias"
        link.symlink_to(self.tree)
        for path in (link, "/", "relative", str(self.tree) + "/."):
            self.check(refused="layout", **{"layout-root": path})
        unit = self.tree / UNIT
        original = self.root / "original"
        unit.rename(original)
        os.link(original, unit)
        self.check(refused="layout")
        unit.unlink()
        unit.symlink_to(original)
        self.check(refused="layout")
        unit.unlink()
        os.mkfifo(unit)
        self.check(refused="layout")


if __name__ == "__main__":
    unittest.main()
