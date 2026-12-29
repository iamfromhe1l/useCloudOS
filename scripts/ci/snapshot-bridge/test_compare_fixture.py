import copy
import io
import os
import tarfile
import tempfile
import unittest
from pathlib import Path

from compare_fixture import PAGES, SAVED, change, guarded, seed, verify, verify_rejection


class CompareFixture(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.album = Path(tmp.name) / "Album"
        self.album.mkdir()
        seed(self.album)
        stream = io.BytesIO()
        with tarfile.open(fileobj=stream, mode="w") as out:
            for item in sorted(self.album.iterdir()):
                out.add(item, arcname=item.name)
        stream.seek(0)
        with tarfile.open(fileobj=stream) as saved:
            self.entries = {m.name: saved.extractfile(m).read() for m in saved if m.isfile()}
        change(self.album)

    def test_tar_and_current(self):
        self.assertEqual(self.entries, SAVED)
        current = self.album / "Compare/Receipt.pdf"
        self.assertNotEqual(current.read_bytes(), self.entries["Compare/Receipt.pdf"])
        self.assertEqual(current.stat().st_size, len(self.entries["Compare/Receipt.pdf"]))
        with guarded(self.album):
            with self.assertRaises(FileNotFoundError):
                (self.album / "Compare/gone").stat()
            with self.assertRaises(PermissionError):
                (self.album / "Locked/item").stat()
            with self.assertRaises(NotADirectoryError):
                (self.album / "Replaced/item").stat()
            self.assertTrue((self.album / "Compare/link").is_symlink())
            self.assertTrue((self.album / "Compare/was-file").is_dir())
            fd = os.open(self.album / "Compare/resized", os.O_PATH | os.O_NOFOLLOW)
            try:
                self.assertEqual(os.fstat(fd).st_size, 6)
            finally:
                os.close(fd)

    def test_content_boundaries(self):
        boundary = self.entries["Verify/boundary"]
        self.assertEqual(len(boundary), 8 << 20)
        self.assertEqual((self.album / "Verify/boundary").read_bytes(), boundary[:-1] + b"Z")
        self.assertEqual(len(self.entries["Verify/oversize"]), (8 << 20) + 1)
        for name in ("Verify/empty", "Compare/.hidden"):
            self.assertEqual(self.entries[name], (self.album / name).read_bytes())

    def test_content_scope(self):
        selected = "Compare/Receipt.pdf"
        with guarded(self.album, selected):
            (self.album / selected).read_bytes()
        with self.assertRaisesRegex(AssertionError, "expected selected"):
            with guarded(self.album, selected):
                pass
        with self.assertRaisesRegex(AssertionError, "content accessed"):
            with guarded(self.album, selected):
                (self.album / selected).read_bytes()
                (self.album / "Compare/.hidden").read_bytes()
        with self.assertRaisesRegex(AssertionError, "content accessed"):
            with guarded(self.album, selected):
                (self.album / selected).write_bytes(b"now!")

    def test_watch_read(self):
        with self.assertRaisesRegex(AssertionError, "content accessed"):
            with guarded(self.album):
                (self.album / "Compare/Receipt.pdf").read_bytes()

    def test_watch_transient_write(self):
        with self.assertRaisesRegex(AssertionError, "tree changed"):
            with guarded(self.album):
                p = self.album / "Compare/transient"
                p.touch()
                p.unlink()

    def test_pages_and_identity(self):
        names = sorted(n.split("/")[1] for n in self.entries if n.startswith("Pages/"))
        self.assertEqual([r["name"] for r in PAGES["Pages", ""][1]], names[:100])
        self.assertEqual(PAGES["Pages", ""][0], names[99])
        selection = dict(plan="p", snapshot="s", revision="r", folder="Pages", after="p099")
        page = {"entries": [{"name": "p100", "directory": False, "size": 1}],
                "comparison": {**selection, "source": "Album", "files": [
                    {"name": "p100", "status": "size_changed", "currentSize": 2}]}}
        verify(page, **selection)
        for key in ("plan", "source", "snapshot", "revision", "folder", "after", "files"):
            wrong = copy.deepcopy(page)
            wrong["comparison"][key] = "stale"
            with self.assertRaises(AssertionError):
                verify(wrong, **selection)
        del page["comparison"]
        with self.assertRaises(AssertionError):
            verify(page, **selection)

    def test_unknown_is_not_missing(self):
        for folder in ("Locked", "Replaced"):
            selection = dict(plan="p", snapshot="s", revision="r", folder=folder, after="")
            entry = {"name": "item", "status": "unknown"}
            page = {"entries": [{"name": "item", "directory": False, "size": 4}],
                    "comparison": {**selection, "source": "Album", "files": [entry]}}
            verify(page, **selection)
            for invalid in ({"currentSize": 0}, {"status": "missing"}):
                page["comparison"]["files"] = [entry | invalid]
                with self.assertRaises(AssertionError):
                    verify(page, **selection)

    def test_rejection_no_metadata(self):
        for status in (401, 403, 409):
            expected = {"error": {"code": "synthetic"}}
            verify_rejection(status, expected, expected_status=status, expected_body=expected)
            for key in ("comparison", "entries", "currentSize", "files"):
                with self.assertRaises(AssertionError):
                    verify_rejection(status, expected | {key: []}, expected_status=status,
                                     expected_body=expected)
