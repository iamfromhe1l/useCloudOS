import hashlib
import os
from pathlib import Path
import tempfile
import unittest

from runtime import admit, check_plan, closure, index_hashes, inventory, verify


class Handoff(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.node = self.root / "offline/node"
        self.node.parent.mkdir()
        self.node.write_bytes(b"fixture")
        self.manifest = self.root / "evidence/offline.sha256"
        self.manifest.parent.mkdir()
        self.data = inventory(self.root)
        self.manifest.write_bytes(self.data)
        self.digest = hashlib.sha256(self.data).hexdigest()

    def test_files_profile_without_restic_preserves_inventory(self):
        (self.root / "evidence/signed.sha256").write_text("synthetic fixture")
        admit(self.root, "files")
        verify(self.root, self.digest)
        for profile in ("", "other", "containers", "backup"):
            with self.assertRaises(ValueError):
                admit(self.root, profile)
        with self.assertRaises(ValueError):
            admit(self.root, "backup", "a" * 64)
        restic = self.root / "restic"
        restic.write_bytes(b"invalid synthetic restic")
        with self.assertRaises(ValueError):
            admit(self.root, "backup", "a" * 64)
        with self.assertRaises(ValueError):
            admit(self.root, "files")
        restic.unlink()
        restic.symlink_to(self.node)
        with self.assertRaises(ValueError):
            admit(self.root, "files")
        with self.assertRaises(ValueError):
            admit(self.root, "backup", hashlib.sha256(self.node.read_bytes()).hexdigest())
        self.node.write_bytes(b"changed")
        with self.assertRaises(ValueError):
            verify(self.root, self.digest)

    def test_backup_version_after_digest(self):
        (self.root / "evidence/signed.sha256").write_text("synthetic fixture")
        restic = self.root / "restic"
        for version in ("0.20.0", "0.20.1"):
            restic.write_text(f"#!/bin/sh\nprintf 'restic {version} fixture\\n'\n")
            restic.chmod(0o700)
            digest = hashlib.sha256(restic.read_bytes()).hexdigest()
            if version == "0.20.0":
                admit(self.root, "backup", digest)
            else:
                with self.assertRaises(ValueError):
                    admit(self.root, "backup", digest)

    def test_exact(self):
        verify(self.root, self.digest)
        with self.assertRaises(ValueError):
            verify(self.root, "0" * 64)

    def test_noncanonical(self):
        for bad in (self.data * 2, self.data.replace(b"/node", b"/../node"),
                    self.data.replace(b"/node", b"//node"), self.data.rstrip()):
            self.manifest.write_bytes(bad)
            with self.assertRaises(ValueError):
                verify(self.root, hashlib.sha256(bad).hexdigest())

    def test_unexpected_entries(self):
        extra = self.node.with_name("extra")
        for create in (extra.touch, lambda: extra.symlink_to(self.node),
                       lambda: extra.hardlink_to(self.node), lambda: os.mkfifo(extra)):
            create()
            with self.assertRaises(ValueError):
                verify(self.root, self.digest)
            extra.unlink()
        extra.mkdir()
        with self.assertRaises(ValueError):
            verify(self.root, self.digest)
        extra.rmdir()
        self.node.write_bytes(b"changed")
        with self.assertRaises(ValueError):
            verify(self.root, self.digest)
        self.node.unlink()
        with self.assertRaises(ValueError):
            verify(self.root, self.digest)


class OfflineInputs(unittest.TestCase):
    def test_runtime_pins(self):
        lock = (Path(__file__).resolve().parents[2] / "package-lock.json").read_bytes()
        selected = closure(lock)
        self.assertEqual(len(selected), 18)
        for name, version in {
            "vite": "8.3.4",
            "@playwright/test": "1.64.1",
            "vite/node_modules/lightningcss-linux-x64-gnu": "1.33.0",
            "@rolldown/binding-linux-x64-gnu": "1.2.14",
        }.items():
            self.assertEqual(selected["node_modules/" + name]["version"], version)
        with self.assertRaises(ValueError):
            closure(lock + b" ")

    def test_index_identity(self):
        key = ("fixture", "1:2", "amd64")
        lines = "Package: fixture\nVersion: 1:2\nArchitecture: amd64\nSHA256: abc\n\n".splitlines()
        self.assertEqual(index_hashes(lines, {key}), {key: "abc"})
        self.assertEqual(index_hashes(lines, {("fixture", "1:3", "amd64")}), {})

    def test_download_plan(self):
        plan = "'https://snapshot.debian.org/example' fixture.deb 3 SHA256:test"
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp, "fixture.deb")
            path.write_bytes(b"abc")
            check_plan(plan, [path])
            for bad in ("", plan.replace("snapshot.debian.org", "example.invalid"), plan + "\n" + plan):
                with self.assertRaises(ValueError):
                    check_plan(bad, [path])
            with self.assertRaises(ValueError):
                check_plan(plan, [])
            path.write_bytes(b"ab")
            with self.assertRaises(ValueError):
                check_plan(plan, [path])


if __name__ == "__main__":
    unittest.main()
