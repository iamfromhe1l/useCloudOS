import hashlib
import io
import stat
import tempfile
import unittest
import zipfile
import zlib
from pathlib import Path

from folder_export import fingerprint, seed, verify

# Independent controls for the reader. No Files writer or copied response.
FILES = [("Export/North/отчёт №1.bin", bytes.fromhex("006e6f727468ff")),
         ("Export/South/отчёт №1.bin", bytes.fromhex("736f757468000a")),
         ("Export/zero.txt", b"")]
MEMBERS = FILES + [(d, b"") for d in ("Export/", "Export/North/", "Export/South/", "Export/Empty/")]


def sample(entries, compression=zipfile.ZIP_STORED):
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", compression=compression) as archive:
        for name, data in entries:
            archive.writestr(name, data)
    return out.getvalue()


def check(blob, *, folder="Export", hidden=False, counts=(3, 3, 14), override=None, sha=None):
    files, folders, size = counts
    headers = {"Content-Type": "application/zip", "Content-Length": str(len(blob)),
               "X-Archive-CRC32": str(zlib.crc32(blob)), "X-Archive-Files": str(files),
               "X-Archive-Folders": str(folders), "X-Archive-Bytes": str(size)}
    headers.update(override or {})
    verify(blob, sha256=sha or hashlib.sha256(blob).hexdigest(),
           headers=headers, folder=folder, hidden=hidden)


class FolderExport(unittest.TestCase):
    def test_tree(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            chosen = seed(root)
            before = fingerprint(root)
            self.assertTrue((root / "Linked/alias").is_symlink())
            self.assertTrue((root / "Special/pipe").is_fifo())
            check(sample([(n, (root / n).read_bytes()) for n, _ in FILES] + MEMBERS[3:]))
            self.assertEqual(before, fingerprint(root))
            (chosen / "zero.txt").write_bytes(b"changed")
            self.assertNotEqual(before, fingerprint(root))

    def test_empty(self):
        check(sample([("EmptyOnly/", b"")]), folder="EmptyOnly", counts=(0, 0, 0))
        with self.assertRaises(ValueError):
            check(sample([]), folder="EmptyOnly", counts=(0, 0, 0))

    def test_hidden(self):
        entries = MEMBERS + [("Export/.hidden/", b""), ("Export/.hidden/item", b"hidden"),
                             ("Export/South/.note", b"note")]
        check(sample(entries), hidden=True, counts=(5, 4, 24))
        with self.assertRaises(ValueError):
            check(sample(entries))
        with self.assertRaises(ValueError):
            check(sample(entries + [("Export/.upload-pending", b"pending")]),
                  hidden=True, counts=(5, 4, 24))

    def test_exact_members(self):
        link = zipfile.ZipInfo("Export/zero.txt")
        link.external_attr = stat.S_IFLNK << 16
        for entries in [MEMBERS[:-1], MEMBERS + [("../other", b"x")],
                        MEMBERS + [("Export/North/.upload-part", b"partial")],
                        MEMBERS[:2] + [(link, b"")] + MEMBERS[3:],
                        [(FILES[0][0], FILES[1][1])] + MEMBERS[1:],
                        [(FILES[0][0].split("/")[-1], FILES[0][1])] + MEMBERS[1:]]:
            with self.subTest(entries=entries), self.assertRaises(ValueError):
                check(sample(entries))
        with self.assertWarnsRegex(UserWarning, "Duplicate name"):
            duplicate = sample(MEMBERS + FILES[:1])
        with self.assertRaises(ValueError):
            check(duplicate)
        with self.assertRaises(ValueError):
            check(sample(MEMBERS, zipfile.ZIP_DEFLATED))

    def test_headers(self):
        blob = sample(MEMBERS)
        for key in ["Content-Type", "Content-Length", "X-Archive-CRC32",
                    "X-Archive-Files", "X-Archive-Folders", "X-Archive-Bytes"]:
            with self.subTest(key=key), self.assertRaises(ValueError):
                check(blob, override={key: "9999999999"})

    def test_integrity(self):
        blob = sample(MEMBERS)
        damaged = blob.replace(b"north", b"wrong", 1)
        with self.assertRaisesRegex(ValueError, "download integrity"):
            check(damaged, sha=hashlib.sha256(blob).hexdigest())
        with self.assertRaises(zipfile.BadZipFile):
            check(damaged)
        with self.assertRaises(zipfile.BadZipFile):
            check(blob[:-22])
