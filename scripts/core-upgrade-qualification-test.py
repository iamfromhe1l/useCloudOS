"""Subprocess tests using the existing synthetic deployment fixture builder."""
import json
import os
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


# Go 1.27 -race -json, isolated PG 16.2. Only output events removed.
TRACE = b"""{"Time":"2026-12-31T02:46:32.62105605Z","Action":"start","Package":"usecloudos/backend/internal/database"}
{"Time":"2026-12-31T02:46:32.656921319Z","Action":"run","Package":"usecloudos/backend/internal/database","Test":"TestCoreUpgradeRecovery"}
{"Time":"2026-12-31T02:46:34.229247359Z","Action":"run","Package":"usecloudos/backend/internal/database","Test":"TestCoreUpgradeRecovery/existing_target"}
{"Time":"2026-12-31T02:46:34.229536339Z","Action":"run","Package":"usecloudos/backend/internal/database","Test":"TestCoreUpgradeRecovery/existing_target/already_empty"}
{"Time":"2026-12-31T02:46:35.411401094Z","Action":"pass","Package":"usecloudos/backend/internal/database","Test":"TestCoreUpgradeRecovery/existing_target/already_empty","Elapsed":1.18}
{"Time":"2026-12-31T02:46:35.411426291Z","Action":"run","Package":"usecloudos/backend/internal/database","Test":"TestCoreUpgradeRecovery/existing_target/other_schema"}
{"Time":"2026-12-31T02:46:36.315706032Z","Action":"pass","Package":"usecloudos/backend/internal/database","Test":"TestCoreUpgradeRecovery/existing_target/other_schema","Elapsed":0.9}
{"Time":"2026-12-31T02:46:36.315715586Z","Action":"run","Package":"usecloudos/backend/internal/database","Test":"TestCoreUpgradeRecovery/existing_target/public_function"}
{"Time":"2026-12-31T02:46:37.395715344Z","Action":"pass","Package":"usecloudos/backend/internal/database","Test":"TestCoreUpgradeRecovery/existing_target/public_function","Elapsed":1.08}
{"Time":"2026-12-31T02:46:37.395740792Z","Action":"pass","Package":"usecloudos/backend/internal/database","Test":"TestCoreUpgradeRecovery/existing_target","Elapsed":3.17}
{"Time":"2026-12-31T02:46:37.589065044Z","Action":"pass","Package":"usecloudos/backend/internal/database","Test":"TestCoreUpgradeRecovery","Elapsed":4.93}
{"Time":"2026-12-31T02:46:38.596749981Z","Action":"pass","Package":"usecloudos/backend/internal/database","Elapsed":5.976}
"""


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

    def rehearsal(self):
        # Serial subtests, as emitted by TestCoreUpgradeRecovery under go test -json.
        root, group = results["ROOT"], results["GROUP"]

        def event(action, **fields):
            return dict(Action=action, Package="usecloudos/backend/internal/database", **fields)

        rows = [event("start"), event("run", Test=root),
                event("output", Test=root, Output="PRIVATE"), event("run", Test=group)]
        for leaf in sorted(results["REQUIRED"] - {root, group}):
            rows.extend([event("run", Test=leaf), event("pass", Test=leaf)])
        return rows + [event("pass", Test=group), event("pass", Test=root), event("pass")]

    def evidence(self, raw, valid=False):
        path = self.source.root / "events"
        path.write_bytes(raw)
        report = self.check(None if valid else "invalid-recovery-evidence",
                            events=path, **{"events-sha256": sha(raw)})
        self.assertEqual(report["recovery"], "synthetic-rehearsal-log-pass" if valid else "unknown")

    def test_evidence(self):
        rows = self.rehearsal()
        self.evidence(b"".join(map(beta["encode"], rows)), valid=True)
        path = self.source.root / "events"
        self.check("invalid-recovery-evidence", events=path)
        self.check("invalid-recovery-evidence", events=path, **{"events-sha256": "0" * 64})
        skipped = rows[:5] + [dict(rows[5], Action="skip")] + rows[6:]
        for events in (rows[:-1], rows[:4] + rows[6:], skipped,
                       [r for r in rows if r["Action"] == "pass"]):
            self.evidence(b"".join(map(beta["encode"], events)))

    def test_impossible_order(self):
        rows = self.rehearsal()
        for case, source, destination in (
                ("group before root", 3, 1), ("child before group", 4, 3),
                ("root before group pass", 11, 10), ("group before active child pass", 10, 9),
                ("group before last child starts", 10, 8), ("overlapping serial siblings", 6, 5)):
            with self.subTest(case=case):
                wrong = rows.copy()
                wrong.insert(destination, wrong.pop(source))
                self.evidence(b"".join(map(beta["encode"], wrong)))

    def test_go_stream(self):
        # Replay the raw stream when supplied, otherwise use the captured run/pass trace.
        raw = (beta["read"](os.environ["CORE_UPGRADE_EVENTS"], 4 * beta["MIB"])
               if "CORE_UPGRADE_EVENTS" in os.environ else TRACE)
        self.evidence(raw, valid=True)


if __name__ == "__main__":
    unittest.main()
