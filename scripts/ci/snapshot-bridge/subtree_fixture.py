"""Disposable snapshot input and independent, non-extracting TAR oracle."""

import io
import tarfile
from pathlib import Path

SELECTED = "Photos/2025"
MIB = 1 << 20
# Explicit members relative to the selected directory. None denotes a directory.
MEMBERS = {
    "": None,
    "Empty": None,
    "North": None,
    "North/frame.bin": b"north\0\xff",
    "South": None,
    "South/frame.bin": b"south\0\xfe",
    "South/кадр & 1.txt": b"utf8-name",
    "zero": b"",
}


def seed(source: Path):
    """Call only inside an empty bridge work directory before snapshot creation."""
    source.mkdir(mode=0o700, exist_ok=True)
    for name, data in MEMBERS.items():
        path = source / SELECTED / name
        if data is None:
            path.mkdir(parents=True)
        else:
            path.write_bytes(data)
    for other in ["Photos/20250", "Photos/2024", "Outside/2025"]:
        sibling = source / other / "North"
        sibling.mkdir(parents=True)
        (sibling / "frame.bin").write_bytes(b"outside:" + other.encode())
    (source / "frame.bin").write_bytes(b"outside:root")


def fingerprint(path: Path):
    """Include identity and metadata except atime. Only called for this tiny tree."""
    s = path.lstat()
    if path.is_symlink():
        raise ValueError("unexpected link")
    if path.is_dir():
        value = {child.name: fingerprint(child) for child in sorted(path.iterdir())}
    elif path.is_file() and s.st_size < 1024:
        value = path.read_bytes()
    else:
        raise ValueError("unexpected source entry")
    return s.st_ino, s.st_mode, s.st_ctime_ns, s.st_mtime_ns, value


def check_download(payload, headers, *, archive_root, members=MEMBERS):
    """archive_root comes from the agreed contract, never the returned TAR."""
    if not 1024 <= len(payload) <= 9 * MIB or len(payload) % 512:
        raise ValueError("bad size")
    expected = {
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
        "content-type": "application/x-tar",
        "content-length": str(len(payload)),
        "content-disposition": 'attachment; filename=snapshot-folder.tar',
    }
    if any(headers.get(key) != value for key, value in expected.items()):
        raise ValueError("bad download headers")
    wanted = {archive_root + ("/" + n if n else ""): v for n, v in members.items()}
    seen = set()
    total = paths = end = 0
    with tarfile.open(fileobj=io.BytesIO(payload), mode="r:") as archive:
        for entry in archive:
            name = entry.name
            paths += len(name.encode()) + int(entry.isdir())
            if name != archive_root and name.rpartition("/")[0].casefold() not in seen:
                raise ValueError("missing parent before child")
            if set(entry.pax_headers) - {"path"} or entry.uid or entry.gid or entry.uname or entry.gname:
                raise ValueError("unexpected identifying metadata")
            total += entry.size
            if paths > 65536 or len(seen) >= 256 or total > 8 * MIB or entry.size < 0:
                raise ValueError("budget exceeded")
            if name not in wanted or name.casefold() in seen:
                raise ValueError("unexpected or duplicate member")
            seen.add(name.casefold())
            data = wanted[name]
            directory = data is None
            if entry.type != (tarfile.DIRTYPE if directory else tarfile.REGTYPE):
                raise ValueError("unexpected member type")
            if entry.mode != (0o700 if directory else 0o600) or entry.linkname:
                raise ValueError("unexpected metadata")
            if entry.size != (0 if directory else len(data)):
                raise ValueError("wrong member size")
            if not directory and archive.extractfile(entry).read() != data:
                raise ValueError("wrong member bytes")
            end = entry.offset_data + entry.size
            if any(payload[end:((end + 511) // 512 * 512)]):
                raise ValueError("nonzero member padding")
    if len(seen) != len(wanted) or len(payload) - ((end + 511) // 512 * 512) < 1024:
        raise ValueError("missing members or trailer")
    if any(payload[end:]):
        raise ValueError("trailing data")


if __name__ == "__main__":
    import json
    import sys

    if sys.argv[1] == "seed":
        seed(Path(sys.argv[2]))
    elif sys.argv[1] == "fingerprint":
        import hashlib
        for item in ["Photos", "Outside", "frame.bin"]:
            print(hashlib.sha256(repr(fingerprint(Path(sys.argv[2]) / item)).encode()).hexdigest())
    elif sys.argv[1] == "verify":
        folder = sys.argv[2]
        if folder not in (SELECTED, SELECTED + "/Empty"):
            raise ValueError("unknown selection")
        check_download(sys.stdin.buffer.read(9 * MIB + 1), json.loads(sys.argv[3]),
                       archive_root=folder, members=MEMBERS if folder == SELECTED else {"": None})
    else:
        raise ValueError("unknown action")
