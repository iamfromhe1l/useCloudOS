"""Check browser inputs and literal outputs independently of the Go matcher."""
import hashlib
import json
from pathlib import Path
import sys
import tarfile
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))
import search_fixture as f


class SearchVectors(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name) / "vectors"
        f.generate(self.root)
        self.index = json.loads((self.root / "oracle.json").read_text(encoding="utf-8"))

    def read(self, key):
        with tarfile.open(self.root / (key + ".tar")) as t:
            return [(e.name, None if e.isdir() else t.extractfile(e).read()) for e in t]

    def test_pins(self):
        other = self.root.parent / "repeat"
        f.generate(other)
        self.assertEqual(len(self.index), 9)
        for file in self.root.iterdir():
            self.assertEqual(file.read_bytes(), (other / file.name).read_bytes())
        for key, item in self.index.items():
            data = (self.root / (key + ".tar")).read_bytes()
            self.assertEqual(hashlib.sha256(data).hexdigest(), item["sha256"])
            if key != "late-truncation":
                self.assertEqual(data[-1024:], bytes(1024))
        self.assertEqual(self.index["selected"]["sha256"],
                         "3429f4db0e54f2f9012cafaad6419493e1a4a3e5f5873cebb0bb2911b12157a7")

    def test_selection_and_copy(self):
        selected = dict(self.read("selected"))
        copy = self.index["selected"]["copy"]
        self.assertEqual(copy["request"], {"file": ".", "copy": "entry", "size": "9",
                                           "entry": "Семья/Отчёт 2026.pdf"})
        data = selected[copy["request"]["entry"]]
        self.assertEqual(data.hex(), copy["bodyHex"])
        self.assertEqual(hashlib.sha256(b"usecloud-copy-v1\0" + data).hexdigest(), copy["checksum"])
        self.assertEqual(dict(self.read("previous"))[f.FAMILY], b"family\x00v1")
        self.assertNotEqual(data, dict(self.read("previous"))[f.FAMILY])
        self.assertEqual(dict(self.read("other-plan"))["Чужой/Отчёт 2026.pdf"], b"other")
        self.assertNotIn("Чужой/Отчёт 2026.pdf", selected)
        self.assertEqual(selected["notes"], "отчёт".encode())
        matches = self.index["selected"]["cases"][0]["response"]["matches"]
        self.assertEqual(matches, [{"path": "Архив/Отчёт 2026.pdf", "kind": "file", "size": 4},
                                   {"path": "Семья/Отчёт 2026.pdf", "kind": "file", "size": 9}])

    def test_expected_rows(self):
        for key, item in self.index.items():
            tree = dict(self.read(key))
            for case in item["cases"]:
                req, body = case["request"], case["response"]
                self.assertEqual(req, dict(q=req["q"], search="1", file=".", pick="."))
                if case["status"] != 200:
                    self.assertIsNone(body)
                    continue
                self.assertIs(body["complete"], True)
                self.assertEqual(body["query"], req["q"])
                paths = [row["path"] for row in body["matches"]]
                self.assertEqual(paths, sorted(set(paths)))
                self.assertEqual(not paths, req["q"] in {"отчет", "чужой", "STRASSE", "é"})
                for row in body["matches"]:
                    data = tree[row["path"]]
                    self.assertEqual(row["size"], len(data or b""))
                    self.assertEqual(row["kind"], "directory" if data is None else "file")
        self.assertEqual(len(self.read("boundary")[-1][0].split("/")), 64)
        self.assertEqual(self.read("boundary")[-1][1], b"x")
        self.assertIsNone(self.read("too-deep")[-1][1])

    def test_late_faults(self):
        self.assertEqual(len(self.index["exact"]["cases"][0]["response"]["matches"]), 100)
        rows = self.read("limit")
        self.assertEqual(len(rows), 101)
        self.assertEqual(self.read("late-alias"), rows + [("K.txt", b"a"), ("K.txt", b"b")])
        self.assertEqual(self.read("late-truncation"), rows)
        self.assertEqual((self.root / "late-truncation.tar").read_bytes() + bytes(512),
                         (self.root / "limit.tar").read_bytes())
        for key, code in [("too-deep", 413), ("limit", 413), ("late-alias", 422),
                          ("late-truncation", 422)]:
            self.assertEqual(self.index[key]["cases"][0]["status"], code)
