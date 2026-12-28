"""Synthetic Shared fixture and independent, in-memory download oracle."""

import hashlib
import io
import os
import stat
import zipfile
import zlib
from pathlib import Path

VISIBLE = {
    "North/отчёт №1.bin": b"\x00north\xff",
    "South/отчёт №1.bin": b"south\x00\n",
    "zero.txt": b"",
}
HIDDEN = {".hidden/item": b"hidden", "South/.note": b"note"}
INTERNAL = {".upload-pending": b"pending", "North/.upload-part": b"partial"}


def seed(shared: Path):
    """Create fresh siblings in the bridge's disposable root only."""
    selected = shared / "Export"
    selected.mkdir()
    (selected / "Empty").mkdir()
    for name, data in (VISIBLE | HIDDEN | INTERNAL).items():
        path = selected / name
        path.parent.mkdir(exist_ok=True)
        with path.open("xb") as out:
            out.write(data)
    linked = shared / "Linked"
    linked.mkdir()
    (linked / "alias").symlink_to("../Export/zero.txt")
    special = shared / "Special"
    special.mkdir()
    os.mkfifo(special / "pipe", 0o600)
    (shared / "EmptyOnly").mkdir()
    return selected


def fingerprint(root):
    """Include names, mutation times and identity. Never open a FIFO or follow links."""
    s = root.lstat()
    if stat.S_ISDIR(s.st_mode):
        value = {p.name: fingerprint(p) for p in sorted(root.iterdir())}
    elif stat.S_ISREG(s.st_mode):
        value = hashlib.sha256(root.read_bytes()).hexdigest()
    elif stat.S_ISLNK(s.st_mode):
        value = os.readlink(root)
    else:
        value = None
    return s.st_ino, s.st_mode, s.st_size, s.st_mtime_ns, s.st_ctime_ns, value


def verify(blob, *, sha256, headers, folder, hidden):
    """Compare the download with the bridge's wire hash and the known fixture."""
    if folder not in ("Export", "EmptyOnly") or type(hidden) is not bool:
        raise ValueError("unexpected selection")
    files = VISIBLE | (HIDDEN if hidden else {}) if folder == "Export" else {}
    dirs = ["North/", "South/", "Empty/"] if files else []
    if files and hidden:
        dirs.append(".hidden/")
    logical = sum(map(len, files.values()))
    if len(blob) > logical + 1048576 or hashlib.sha256(blob).hexdigest() != sha256:
        raise ValueError("download integrity")
    values = {k.lower(): v for k, v in headers.items()}
    for key, value in {
        "content-type": "application/zip",
        "content-length": str(len(blob)),
        "x-archive-crc32": str(zlib.crc32(blob)),
        "x-archive-files": str(len(files)),
        "x-archive-folders": str(len(dirs)),
        "x-archive-bytes": str(logical),
    }.items():
        if values.get(key) != value:
            raise ValueError("invalid " + key)
    root = folder + "/"
    expected = {root: b"", **{root + d: b"" for d in dirs}}
    expected.update({root + name: data for name, data in files.items()})
    with zipfile.ZipFile(io.BytesIO(blob)) as archive:
        for item in archive.infolist():
            name = item.filename
            if name != item.orig_filename or name not in expected:
                raise ValueError("unexpected or duplicate member")
            data = expected.pop(name)
            kind = stat.S_IFMT(item.external_attr >> 16)
            if kind not in (0, stat.S_IFDIR if name.endswith("/") else stat.S_IFREG):
                raise ValueError("member type")
            if item.compress_type != zipfile.ZIP_STORED or item.flag_bits & 1:
                raise ValueError("member encoding")
            if item.file_size != len(data) or item.CRC != zlib.crc32(data):
                raise ValueError("member integrity")
            if archive.read(item) != data:
                raise ValueError("member content")
        if expected:
            raise ValueError("missing members")


if __name__ == "__main__":
    import json
    import sys

    root = Path(os.environ["BRIDGE_BIN"]) / "shared" / "ExportCases"
    if sys.argv[1] == "seed":
        root.mkdir()
        seed(root)
        (root / "Deep" / Path(*(["level"] * 35))).mkdir(parents=True)
    elif sys.argv[1] == "verify":
        meta = json.loads(sys.argv[2])
        blob = sys.stdin.buffer.read(1048577 + 24)
        if meta["folder"] == "flat":
            with zipfile.ZipFile(io.BytesIO(blob)) as archive:
                if archive.namelist() != ["zero.txt", "отчёт №1.bin"] or archive.read("zero.txt") or archive.read("отчёт №1.bin") != VISIBLE["North/отчёт №1.bin"]:
                    raise ValueError("legacy selection")
        else:
            verify(blob, **meta)
    elif sys.argv[1] != "check":
        raise ValueError("unknown operation")
    print(hashlib.sha256(json.dumps(fingerprint(root), sort_keys=True).encode()).hexdigest())
