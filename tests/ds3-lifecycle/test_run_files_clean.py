"""Synthetic admission only; never call QEMU or inspect input files."""
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location(
    "run_files_clean", Path(__file__).with_name("run-files-clean.py")
)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class CleanPolicy(unittest.TestCase):
    def test_only_clean_reaches_driver(self):
        calls = []
        runner = lambda *args: calls.append(args)
        inputs = ["base", "base-digest", "payload", "payload-digest"]
        for app, lane in [
            ("files", "update"), ("files", "verify-clean"), ("files", "unknown"),
            ("backup", "clean"), ("containers", "clean"), ("other", "clean"),
        ]:
            with self.assertRaises(ValueError):
                module.main([app, lane, *inputs], runner)
        with self.assertRaises(ValueError):
            module.main(["files", "clean"], runner)
        self.assertEqual(calls, [])
        module.main(["files", "clean", *inputs], runner)
        self.assertEqual(calls, [("files", "clean", *inputs)])


if __name__ == "__main__":
    unittest.main()
