"""Independent inputs for the synthetic Album snapshot and subsequent Shared state."""

import ctypes
import hashlib
import json
import os
import stat
import struct
from contextlib import contextmanager

# Paths within Album. Page boundaries are deliberate, not inferred from a reply.
SAVED = {
    "Compare/.hidden": b"abc",
    "Compare/Receipt.pdf": b"then",
    "Compare/gone": b"was",
    "Compare/link": b"safe",
    "Compare/resized": b"x",
    "Compare/was-file": b"file",
    "Verify/legacy": b"old",
    "Verify/empty": b"",
    "Verify/boundary": b"A" * (8 << 20),
    "Verify/oversize": b"B" * ((8 << 20) + 1),
    "Locked/item": b"item",
    "Replaced/item": b"item",
    **{f"Pages/p{i:03}": b"x" for i in range(101)},
}


def seed(album):
    """Call before the test engine takes the snapshot."""
    for name, data in SAVED.items():
        path = album / name
        path.parent.mkdir(exist_ok=True)
        with path.open("xb") as out:
            out.write(data)


def change(album):
    """Call once after snapshot completion, before establishing the read guard."""
    # The only differing byte is at the inclusive 8 MiB boundary.
    with (album / "Verify/boundary").open("r+b") as f:
        f.seek(-1, os.SEEK_END)
        f.write(b"Z")
    folder = album / "Compare"
    (folder / "Receipt.pdf").write_bytes(b"now!")
    (folder / "gone").unlink()
    (folder / "link").unlink()
    (folder / "link").symlink_to("Receipt.pdf")
    (folder / "resized").write_bytes(b"larger")
    (folder / "was-file").unlink()
    (folder / "was-file").mkdir()
    (folder / "current-only").write_bytes(b"not in snapshot")
    (album / "Replaced/item").unlink()
    (album / "Replaced").rmdir()
    (album / "Replaced").write_bytes(b"now a file")
    (album / "Pages/p100").write_bytes(b"yy")


def row(name, status, size=None):
    item = {"name": name, "status": status}
    if size is not None:
        item["currentSize"] = size
    return item


PAGES = {
    ("Compare", ""): ("", [
        row(".hidden", "same_size", 3),
        row("Receipt.pdf", "same_size", 4),
        row("gone", "missing"),
        row("link", "unknown"),
        row("resized", "size_changed", 6),
        row("was-file", "type_changed"),
    ]),
    ("Locked", ""): ("", [row("item", "unknown")]),
    ("Replaced", ""): ("", [row("item", "unknown")]),
    ("Pages", ""): ("p099", [row(f"p{i:03}", "same_size", 1) for i in range(100)]),
    ("Pages", "p099"): ("", [row("p100", "size_changed", 2)]),
}


def verify(page, *, plan, snapshot, revision, folder, after):
    if not all(isinstance(s, str) and s for s in (plan, snapshot, revision)):
        raise AssertionError("missing trusted selection")
    cursor, rows = PAGES[folder, after]
    entries = [{"name": r["name"], "directory": False,
                "size": len(SAVED[folder + "/" + r["name"]])} for r in rows]
    expected = {"entries": entries, "comparison": {
        "plan": plan, "snapshot": snapshot, "source": "Album", "revision": revision,
        "folder": folder, "after": after, "files": rows}}
    if cursor:
        expected["next"] = cursor
    # JSON equality distinguishes false from 0 and 1.0 from 1.
    if json.dumps(page, sort_keys=True) != json.dumps(expected, sort_keys=True):
        raise AssertionError("unexpected comparison or page identity")


def fingerprint(path):
    s = path.lstat()
    if stat.S_ISREG(s.st_mode):
        value = hashlib.sha256(path.read_bytes()).digest()
    elif stat.S_ISLNK(s.st_mode):
        value = os.readlink(path)
    elif stat.S_ISDIR(s.st_mode):
        value = {p.name: fingerprint(p) for p in path.iterdir()}
    else:
        raise AssertionError("unexpected fixture type")
    return s.st_ino, s.st_mode, s.st_size, s.st_mtime_ns, s.st_ctime_ns, value


@contextmanager
def guarded(album, selected=None):
    """Linux non-root bridge only. Fingerprints run outside the monitored interval."""
    locked = album / "Locked"
    mode = stat.S_IMODE(locked.stat().st_mode)
    before = fingerprint(album)
    libc = ctypes.CDLL(None, use_errno=True)
    fd = libc.inotify_init1(os.O_NONBLOCK | os.O_CLOEXEC)
    if fd < 0:
        raise OSError(ctypes.get_errno(), "inotify_init1")
    try:
        chosen = None
        for path in [album, *album.rglob("*")]:
            if path.is_symlink():
                continue
            # Modify, move, create, delete. Also detect regular file reads and opens.
            mask = 0x002 | 0x0C0 | 0x300
            if path.is_file():
                mask |= 0x001 | 0x020
            wd = libc.inotify_add_watch(fd, os.fsencode(path), mask)
            if selected is not None and path == album / selected:
                chosen = wd
            if wd < 0:
                raise OSError(ctypes.get_errno(), "inotify_add_watch")
        locked.chmod(0)
        if os.access(locked, os.X_OK):
            raise AssertionError("fixture requires an unprivileged process")
        yield
        seen = 0
        while True:
            try:
                events = os.read(fd, 65536)
            except BlockingIOError:
                break
            offset = 0
            while offset < len(events):
                wd, event, _, length = struct.unpack_from("iIII", events, offset)
                offset += 16 + length
                if wd != chosen or event & ~(0x001 | 0x020):
                    raise AssertionError("current content accessed or tree changed")
                seen |= event
        if selected is not None and (not seen & 0x020 or
                                     (SAVED[selected] and not seen & 0x001)):
            raise AssertionError("expected selected file read")
    finally:
        os.close(fd)
        locked.chmod(mode)
    # chmod of the synthetic Locked directory is the only expected ctime delta.
    before[-1]["Locked"] = (*before[-1]["Locked"][:4], locked.stat().st_ctime_ns,
                            before[-1]["Locked"][-1])
    if before != fingerprint(album):
        raise AssertionError("current tree changed")


def verify_rejection(status, body, *, expected_status, expected_body):
    """Pin the public error independently. Never accept a metadata-bearing denial."""
    if expected_status < 400 or status != expected_status or body != expected_body:
        raise AssertionError("unexpected comparison rejection")


if __name__ == "__main__":
    import sys
    from pathlib import Path

    album = Path(os.environ["BRIDGE_BIN"]) / "shared" / "Album"
    if sys.argv[1] == "seed":
        album.mkdir(parents=True)
        seed(album)
    elif sys.argv[1] == "change":
        change(album)
    else:
        selection = json.loads(sys.argv[2])
        with guarded(album, selection.get("read")):
            print("watching", flush=True)
            body = json.load(sys.stdin)
            status = int(sys.argv[1])
            if status == 200:
                if "name" in selection:
                    selection.pop("read", None)
                    # Go independently bounds and parses the observation time.
                    if not body.pop("observedAt") or body != selection:
                        raise AssertionError("unexpected content response")
                else:
                    verify(body, **selection)
            else:
                code, message = {
                    403: ("PERMISSION_DENIED", "Comparison access unavailable"),
                    422: ("COMPARISON_UNAVAILABLE", "Comparison unavailable"),
                    503: ("APP_UNAVAILABLE", "Comparison unavailable"),
                    409: ("COMPARISON_UNAVAILABLE", "Comparison unavailable"),
                }[status]
                verify_rejection(status, body, expected_status=status,
                                 expected_body={"error": {"code": code, "message": message}})
