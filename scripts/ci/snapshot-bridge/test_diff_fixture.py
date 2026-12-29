import hashlib
import io
from pathlib import Path
import sys
import tarfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))
import diff_fixture as f


def decode(data):
    with tarfile.open(fileobj=io.BytesIO(data)) as t:
        return [(e.name, None if e.isdir() else t.extractfile(e).read()) for e in t]


class SnapshotPair(unittest.TestCase):
    def test_pair(self):
        a, b = f.pair()
        self.assertNotEqual(hashlib.sha256(a).digest(), hashlib.sha256(b).digest())
        self.assertEqual((a, b), f.pair())
        for data, tree in zip((a, b), (f.BEFORE, f.AFTER)):
            self.assertEqual(decode(data), list(tree.items()))
        for before, after, rows in ((f.BEFORE, f.AFTER, f.FORWARD),
                                    (f.AFTER, f.BEFORE, f.REVERSE)):
            self.assertEqual([r[0] for r in rows], sorted((before.keys() | after.keys()) - f.COMMON.keys()))
            for path, op, old, new in rows:
                for tree, shape in ((before, old), (after, new)):
                    self.assertEqual(path in tree, shape is not None)
                    if path in tree:
                        self.assertEqual(shape, "dir" if tree[path] is None else len(tree[path]))
                if op == "changed":
                    self.assertNotEqual(before[path], after[path])

    def test_both_sides(self):
        original = f.pair()
        for side in range(2):
            for fault in ("pax", "corrupt", "aliases", "duplicate"):
                pair = f.pair(fault, side)
                self.assertEqual(pair[1-side], original[1-side])
                self.assertNotEqual(pair[side], original[side])
                rows = decode(pair[side])
                if fault == "pax":
                    self.assertEqual(rows, decode(original[side]))
                elif fault == "corrupt":
                    self.assertNotEqual(dict(rows)["Folder/память.txt"], f.COMMON["Folder/память.txt"])
                else:
                    self.assertLess(len({p.casefold() for p, _ in rows}), len(rows))

    def test_bounds(self):
        for n, width in ((256, 128), (256, 129), (257, 8)):
            left, right = map(decode, f.limits(n, width))
            self.assertEqual(left, right[:1])
            self.assertEqual(len(right)-1, n)
            self.assertEqual(sum(len(p.encode()) for p, _ in right[1:]), n*(128+width))
