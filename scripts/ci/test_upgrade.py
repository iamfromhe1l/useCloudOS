from contextlib import redirect_stdout
import io
from pathlib import Path
import runpy
import unittest

check_upgrade = runpy.run_path(str(Path(__file__).resolve().parents[1] / "core-upgrade-results.py"))["check_upgrade"]


class UpgradeEvidence(unittest.TestCase):
    def test_exact_upgrade_passes(self):
        package = "usecloudos/backend/internal/database"
        root = "TestCoreUpgradeRecovery"
        group = root + "/existing_target"
        names = [group + "/" + name for name in ("already_empty", "other_schema", "public_function")]
        events = [dict(Action="pass", Package=package, Test=name) for name in names + [group, root]]
        events.append(dict(Action="pass", Package=package))
        with redirect_stdout(io.StringIO()):
            check_upgrade(events)
        for index, event in enumerate(events):
            rest = events[:index] + events[index + 1:]
            for replacement in ([], [dict(event, Action="skip")], [dict(event, Action="fail")],
                                [event, event], [dict(event, Package="internal/database")],
                                [dict(event, Test=event.get("Test", "") + "_other")]):
                with self.subTest(index=index, replacement=replacement), self.assertRaises(ValueError):
                    check_upgrade(rest + replacement)
        with self.assertRaises(ValueError):
            check_upgrade(events + [dict(Action="skip", Package=package, Test="extra")])
