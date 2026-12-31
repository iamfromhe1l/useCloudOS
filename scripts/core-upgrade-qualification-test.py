"""Subprocess tests using the existing synthetic deployment fixture builder."""
import json
from pathlib import Path
import runpy
import subprocess
import sys
import unittest

HERE = Path(__file__).resolve().parent
fixture = runpy.run_path(str(HERE / "core-deployment-check-test.py"))
beta = runpy.run_path(str(HERE / "core-beta.py"))
results = runpy.run_path(str(HERE / "core-upgrade-results.py"))
sha = beta["digest"]


class Qualification(unittest.TestCase):
    def setUp(self):
        self.source = fixture["EvidenceTest"]()
        self.addCleanup(self.source.doCleanups)
        self.source.setUp()
        self.args = dict(self.source.args)
        self.args = {key: self.args[key] for key in
                     ("layout-root", "architecture", "running-version", "running-commit")}
        self.args.update({"package-state": "install ok installed", "package-version": "2.0"})
        self.wrap("installed")
        self.candidate("2.1")

    def candidate(self, version, binary=None, commit="b"):
        self.source.package("candidate", version, commit * 40, binary or fixture["ELF"] + b"B")
        self.wrap("candidate")

    def wrap(self, role):
        args = self.source.args
        path = args[role + "-archive"]
        folder = self.source.root / (role + args[role + "-version"])
        folder.mkdir(exist_ok=True)
        info = beta["metadata"]("amd64", args[role + "-version"], args[role + "-commit"],
                                args[role + "-binary-sha256"], sha(path.read_bytes()))
        path.rename(folder / beta["filename"](info))
        raw = beta["encode"](info)
        (folder / "manifest.json").write_bytes(raw)
        self.args[role] = folder
        self.args[role + "-sha256"] = sha(raw)

    def check(self, blocker=None, **changes):
        cmd = [sys.executable, "-I", HERE / "core-upgrade-qualification.py"]
        for key, value in {**self.args, **changes}.items():
            cmd.extend(["--" + key, str(value)])
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=15)
        self.assertEqual(result.stderr, "")
        self.assertEqual(result.returncode, 2 if blocker else 0)
        self.assertNotIn(str(self.source.root), result.stdout)
        self.assertNotIn("PRIVATE", result.stdout)
        report = json.loads(result.stdout)
        self.assertFalse(report["install_authorized"])
        self.assertFalse(report["runtime_verified"])
        self.assertEqual(report["blockers"], [blocker] if blocker else [])
        return report

    def test_upgrade(self):
        report = self.check()
        self.assertEqual(report["direction"], "upgrade")
        self.assertEqual(report["installed_copy"], "matches")
        self.assertEqual(report["recovery"], "unknown")

    def test_claims(self):
        for name, value, reason in [
                ("architecture", "arm64", "architecture-mismatch"),
                ("package-version", "2.1", "installed-version-mismatch"),
                ("package-state", "install ok unpacked", "incomplete-package-state"),
                ("running-version", "1.0", "running-claim-mismatch"),
                ("running-commit", "0" * 40, "running-claim-mismatch")]:
            with self.subTest(name=name):
                self.check(reason, **{name: value})

    def test_pins(self):
        for role in ("installed", "candidate"):
            self.check(role + "-bundle-unconfirmed", **{role + "-sha256": "0" * 64})
            link = self.source.root / (role + "-alias")
            link.symlink_to(self.args[role])
            self.check(role + "-bundle-unconfirmed", **{role: link})

    def test_damage(self):
        next(self.args["candidate"].glob("*.deb")).write_bytes(b"PRIVATE")
        self.check("candidate-bundle-unconfirmed")

    def test_copy(self):
        for name in ("BINARY", "UNIT", "MANIFEST"):
            path = self.source.tree / fixture[name]
            original = path.read_bytes()
            path.write_bytes(b"PRIVATE")
            self.check("installed-copy-unconfirmed")
            path.write_bytes(original)

    def test_downgrade(self):
        self.candidate("2.0~rc1")
        self.check("downgrade")

    def test_equal(self):
        self.candidate("2.0", fixture["ELF"], "a")
        self.check("already-installed")
        self.candidate("2.0", commit="a")
        self.check("same-version-different-archive")
        self.candidate("2.0-0")
        self.check("same-version-different-archive")

    def test_evidence(self):
        path = self.source.root / "events"
        package = "usecloudos/backend/internal/database"
        passed = dict(Action="pass", Package=package)
        rows = [dict(passed, Test=t) for t in sorted(results["REQUIRED"])]
        rows.insert(0, dict(Action="output", Package=package, Test=results["ROOT"], Output="PRIVATE"))
        passes = rows + [passed]
        rows = ([dict(passed, Action="start")] +
                [dict(passed, Action="run", Test=t) for t in sorted(results["REQUIRED"])] + passes)
        for events in (rows, passes, rows[:-1], rows[:2] + rows[3:], [dict(passed, Action="skip")] + rows):
            raw = b"".join(map(beta["encode"], events))
            path.write_bytes(raw)
            args = {"events": path, "events-sha256": sha(raw)}
            if events is rows:
                self.assertEqual(self.check(**args)["recovery"], "synthetic-rehearsal-log-pass")
                self.check("invalid-recovery-evidence", events=path)
                self.check("invalid-recovery-evidence", events=path, **{"events-sha256": "0" * 64})
            else:
                self.check("invalid-recovery-evidence", **args)


if __name__ == "__main__":
    unittest.main()
