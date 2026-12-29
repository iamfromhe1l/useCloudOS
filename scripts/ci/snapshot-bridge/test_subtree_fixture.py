"""Self-tests for the bridge oracle only. No server responses are synthesized."""

import io
import sys
import tarfile
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from subtree_fixture import MEMBERS, MIB, SELECTED, check_download, fingerprint, seed


def vector(rows):
    output = io.BytesIO()
    with tarfile.open(fileobj=output, mode="w") as tar:
        for name, data in rows:
            item = tarfile.TarInfo(name)
            item.type = tarfile.DIRTYPE if data is None else tarfile.REGTYPE
            item.mode = 0o700 if data is None else 0o600
            if isinstance(data, bytes):
                item.size = len(data)
            elif data is not None:
                item.type, item.mode = data
            tar.addfile(item, io.BytesIO(data) if isinstance(data, bytes) else None)
    return output.getvalue()


def headers(payload):
    return {"cache-control": "no-store", "x-content-type-options": "nosniff",
            "content-type": "application/x-tar", "content-length": str(len(payload)),
            "content-disposition": 'attachment; filename=snapshot-folder.tar'}


class SubtreeOracle(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        source = Path(temp.name) / "Album"
        seed(source)
        self.source = source
        selected = source / SELECTED
        self.rows = [(SELECTED, None)]
        for item in selected.rglob("*"):
            self.rows.append((item.relative_to(source).as_posix(),
                              None if item.is_dir() else item.read_bytes()))

    def check(self, payload, members=MEMBERS):
        check_download(payload, headers(payload), archive_root=SELECTED, members=members)

    def test_exact_and_unchanged(self):
        before = fingerprint(self.source)
        self.check(vector(self.rows))
        self.assertEqual(fingerprint(self.source), before)
        (self.source / SELECTED / "North/frame.bin").write_bytes(b"other")
        self.assertNotEqual(fingerprint(self.source), before)

    def test_scope_and_identity(self):
        for name in ("../frame.bin", "/frame.bin", "Photos/20250/North/frame.bin",
                     SELECTED + "/zero", SELECTED + "/ZERO", SELECTED + "/../frame.bin"):
            with self.subTest(name=name), self.assertRaises(ValueError):
                self.check(vector(self.rows + [(name, b"")]))
        for omitted in (SELECTED, SELECTED + "/Empty", SELECTED + "/zero"):
            with self.assertRaises(ValueError):
                self.check(vector([r for r in self.rows if r[0] != omitted]))

    def test_case_collision_even_when_both_are_declared(self):
        with self.assertRaisesRegex(ValueError, "duplicate"):
            self.check(vector(self.rows + [(SELECTED + "/ZERO", b"")]), {**MEMBERS, "ZERO": b""})

    def test_special_mode_and_bytes(self):
        for bad in [(kind, 0o600) for kind in (tarfile.SYMTYPE, tarfile.LNKTYPE, tarfile.FIFOTYPE)] + [
                (tarfile.REGTYPE, 0o644), b"south\0\xfe"]:
            with self.assertRaises(ValueError):
                self.check(vector([(n, bad if n.endswith("North/frame.bin") else v)
                                   for n, v in self.rows]))

    def test_parent_before_children_and_empty_selection(self):
        with self.assertRaisesRegex(ValueError, "parent"):
            self.check(vector(self.rows[::-1]))
        empty = SELECTED + "/Empty"
        body = vector([(empty, None)])
        check_download(body, headers(body), archive_root=empty, members={"": None})

    def test_framing(self):
        payload = vector(self.rows)
        for bad in (payload[:-1], payload[:1024], payload + payload, payload + bytes(9 * MIB)):
            with self.assertRaises(ValueError):
                self.check(bad)
        for key in headers(payload):
            with self.assertRaises(ValueError):
                check_download(payload, {**headers(payload), key: "wrong"}, archive_root=SELECTED)

    def test_bounds(self):
        def check(members):
            self.check(vector([(SELECTED + ("/" + n if n else ""), data)
                               for n, data in members.items()]), members)
        check({"": None, "exact": bytes(8 * MIB)})
        with self.assertRaises(ValueError):
            check({"": None, "over": bytes(8 * MIB + 1)})
        check({"": None, **{str(n): b"" for n in range(255)}})
        with self.assertRaises(ValueError):
            check({"": None, **{str(n): b"" for n in range(256)}})
        with self.assertRaises(ValueError):
            check({"": None, "nested": None, **{"nested/" + str(n) + "x" * 248: b"" for n in range(254)}})
