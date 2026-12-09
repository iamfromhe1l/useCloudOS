"""Exercise the layout gate only against synthetic, disposable trees."""

from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

CHECK = Path(__file__).with_name("core-deb-layout-check.py")


def check(root):
    return subprocess.run(
        [sys.executable, "-I", str(CHECK), "--root", str(root)],
        capture_output=True, timeout=5,
    ).returncode


class LayoutTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)

    def test_empty_root_and_unsupported_paths(self):
        self.assertEqual(check(self.root), 0)
        for root in ("/", "//", "relative", f"{self.root}/../fixture", f"{self.root}/"):
            with self.subTest(root=root):
                self.assertEqual(check(root), 1)

    def test_known_conflicts(self):
        for relative in (
            "usr/local/bin/cloud-core", "usr/bin/cloud-core",
            "etc/systemd/system/cloud-core.service",
            "etc/systemd/system/cloud-core.service.d",
            "usr/lib/systemd/system/cloud-core.service",
        ):
            with self.subTest(relative=relative):
                path = self.root / relative
                path.parent.mkdir(parents=True, exist_ok=True)
                if relative.endswith(".d"):
                    path.mkdir()
                else:
                    path.touch()
                self.assertEqual(check(self.root), 1)
                self.assertTrue(path.exists())
                path.rmdir() if path.is_dir() else path.unlink()

    def test_links_are_not_followed(self):
        target = self.root / "other"
        target.mkdir()
        (self.root / "usr").symlink_to(target)
        self.assertEqual(check(self.root), 1)
        self.assertEqual(check(self.root / "usr"), 1)
        self.assertEqual(check(self.root / "usr" / "sub"), 1)
        (self.root / "usr").unlink()
        (self.root / "usr/bin").mkdir(parents=True)
        (self.root / "usr/bin/cloud-core").symlink_to(self.root / "missing")
        self.assertEqual(check(self.root), 1)


if __name__ == "__main__":
    unittest.main()
