"""Independent TAR vectors. No extraction or production comparison code."""
import io
import json
from pathlib import Path
import tarfile

# None is a directory. Missing paths are absent from the mapping.
COMMON = {"Folder": None, "Folder/память.txt": b"unchanged-private", "empty": b""}
BEFORE = {
    **COMMON, "Folder/雪.bin": b"AB\x00C", "grown": b"x",
    "lost": b"", "old-dir": None, "switch": b"old",
}
AFTER = {
    "switch": None, "new-dir": None, "added": b"", "grown": b"xyz",
    **COMMON, "Folder/雪.bin": b"AB\x00D",
}

# Literal semantic expectations, independent of wire field names.
# (path, operation, prior shape, next shape). Integers mean file sizes.
FORWARD = (
    ("Folder/雪.bin", "changed", 4, 4),
    ("added", "added", None, 0),
    ("grown", "changed", 1, 3),
    ("lost", "removed", 0, None),
    ("new-dir", "added", None, "dir"),
    ("old-dir", "removed", "dir", None),
    ("switch", "type", 3, "dir"),
)
REVERSE = (
    ("Folder/雪.bin", "changed", 4, 4),
    ("added", "removed", 0, None),
    ("grown", "changed", 3, 1),
    ("lost", "added", None, 0),
    ("new-dir", "removed", "dir", None),
    ("old-dir", "added", None, "dir"),
    ("switch", "type", "dir", 3),
)


def archive(rows, mtime=0):
    stream = io.BytesIO()
    with tarfile.open(fileobj=stream, mode="w", format=tarfile.PAX_FORMAT) as t:
        for path, data in rows:
            h = tarfile.TarInfo(path + ("/" if data is None else ""))
            h.mtime = mtime
            h.type = tarfile.DIRTYPE if data is None else tarfile.REGTYPE
            h.mode = 0o700 if data is None else 0o600
            h.size = len(data or b"")
            t.addfile(h, io.BytesIO(data or b""))
        end = t.offset
    return stream.getvalue()[:end + 1024]


def pair(fault="", side=0):
    trees = [BEFORE, AFTER]
    if fault in ("aliases", "duplicate"):
        name = "EMPTY" if fault == "aliases" else "empty"
        return tuple(archive([*tree.items(), *((name, b""),) * int(i == side)], mtime=i)
                     for i, tree in enumerate(trees))
    payloads = [archive(tree.items(), mtime=i) for i, tree in enumerate(trees)]
    if not fault:
        return tuple(payloads)
    data = bytearray(payloads[side])
    with tarfile.open(fileobj=io.BytesIO(data)) as t:
        entry = t.getmember("Folder/память.txt")
        if fault == "corrupt":
            # Keep the original pin to exercise integrity outside changed rows.
            data[entry.offset_data] ^= 1
        elif fault == "pax":
            # Re-pin this variant separately to isolate physical padding checks.
            at = entry.offset
            if data[at + 156] != ord("x"):
                raise ValueError("missing extended header")
            pos = at + 512 + int(data[at + 124:at + 136].strip(b"\0 "), 8)
            if pos >= entry.offset_data - 512 or data[pos]:
                raise ValueError("expected PAX padding")
            data[entry.offset_data - 513] = 1
        else:
            raise ValueError("unexpected fault")
    payloads[side] = bytes(data)
    return tuple(payloads)


def limits(n, width=8):
    # Nested paths allow a 64 KiB aggregate without exceeding 255 per component.
    prefix = "d" * 127
    return archive([(prefix, None)]), archive([
        (prefix, None), *((prefix + "/" + str(i).zfill(width), b"") for i in range(n))
    ])


def report(rows, unchanged=3):
    changes = []
    for path, op, old, new in rows:
        row = {"path": path, "status": "typeChanged" if op == "type" else op}
        for prefix, value in (("from", old), ("to", new)):
            if value is None:
                continue
            if op != "changed":
                row[prefix + "Kind"] = "directory" if value == "dir" else "file"
            row[prefix + "Size"] = 0 if value == "dir" else value
        changes.append(row)
    summary = {key: sum(c["status"] == key for c in changes)
               for key in ("added", "removed", "changed", "typeChanged")}
    return {"complete": True, "summary": dict(summary, unchanged=unchanged), "changes": changes}


def seed(dest):
    variants = {"pair": pair(), "exact": limits(256, 128), "paths": limits(256, 129),
                "count": limits(257)}
    for fault in ("pax", "duplicate", "corrupt", "aliases"):
        for side in (0, 1):
            variants[fault + str(side)] = pair(fault, side)
    for name, payloads in variants.items():
        folder = dest / name
        folder.mkdir()
        for label, payload in zip(("before", "after"), payloads):
            (folder / label).write_bytes(payload)
    boundary = (("d"*127 + "/" + str(i).zfill(128), "added", None, 0) for i in range(256))
    for name, expected in (("pair", report(FORWARD)), ("reverse", report(REVERSE)),
                           ("exact", report(boundary, 1))):
        (dest / (name + ".json")).write_text(json.dumps(expected), encoding="utf-8")


if __name__ == "__main__":
    import sys
    seed(Path(sys.argv[1]))
