from pathlib import Path
import tempfile
import unittest

from runtime import check_plan, closure, index_hashes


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
