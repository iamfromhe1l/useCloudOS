"""Synthetic browser vectors. Use live plan IDs and entry revisions, never TAR hashes, on wire."""
import hashlib
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from diff_fixture import archive


FAMILY = "Семья/Отчёт 2026.pdf"
HISTORY = "Архив/Отчёт 2026.pdf"
DEEP = "d/" * 62 + "edge"
# Intentionally store the two reports in reverse result order.
SELECTED = [
    ("Семья", None), (FAMILY, b"family\x00v2"),
    ("Архив", None), (HISTORY, b"old!"),
    ("Архив/Пусто", None), ("Архив/Пусто/zero", b""),
    ("Kарта.txt", b"k"), ("Straße", b"ss"),
    ("Архив/E\u0301.txt", b"raw"),
    ("notes", "отчёт".encode()),  # Contents must never count as a match.
]
MATCHES = {
    "отчёт": [(HISTORY, "file", 4), (FAMILY, "file", 9)],
    "семья/ОТЧЁТ": [(FAMILY, "file", 9)],
    "архив": [("Архив", "directory", 0), ("Архив/E\u0301.txt", "file", 3), (HISTORY, "file", 4),
              ("Архив/Пусто", "directory", 0), ("Архив/Пусто/zero", "file", 0)],
    "e\u0301": [("Архив/E\u0301.txt", "file", 3)],
    "é": [],
    "kарта": [("Kарта.txt", "file", 1)],
    "STRASSE": [],  # No multi-character expansion under SimpleFold.
    "отчет": [],  # е and ё are distinct.
    "чужой": [],
}


def vectors():
    yield "selected", archive(SELECTED), 200, MATCHES
    yield "previous", archive([("Семья", None), (FAMILY, b"family\x00v1")]), 200, {
        "отчёт": [(FAMILY, "file", 9)]}
    yield "other-plan", archive([("Чужой", None), ("Чужой/Отчёт 2026.pdf", b"other")]), 200, {
        "отчёт": [("Чужой/Отчёт 2026.pdf", "file", 5)]}

    parents = [("/".join(["d"] * n), None) for n in range(1, 63)] + [(DEEP, None)]
    yield "boundary", archive(parents + [(DEEP + "/leaf", b"x")]), 200, {
        "edge": [(DEEP, "directory", 0), (DEEP + "/leaf", "file", 1)]}
    yield "too-deep", archive(parents + [(DEEP + "/leaf", None)]), 413, {"edge": None}

    rows = [(f"hit-{i:03}", b"x") for i in reversed(range(101))]
    yield "exact", archive(rows[1:]), 200, {
        "hit": [(f"hit-{i:03}", "file", 1) for i in range(100)]}
    full = archive(rows)
    yield "limit", full, 413, {"hit": None}
    yield "late-alias", archive(rows + [("K.txt", b"a"), ("K.txt", b"b")]), 422, {"hit": None}
    # tarfile accepts a single terminator. Backup requires both blocks.
    yield "late-truncation", full[:-512], 422, {"hit": None}


def generate(directory):
    directory.mkdir(mode=0o700)
    manifest = {}
    for key, payload, status, queries in vectors():
        (directory / (key + ".tar")).write_bytes(payload)
        cases = []
        for term, rows in queries.items():
            # The protected runner must add plan, snapshot, source and revision
            # from its own selected point to BOTH objects before strict equality.
            request = dict(search="1", file=".", pick=".", q=term)
            response = None if rows is None else dict(
                complete=True, query=term,
                matches=[dict(path=p, kind=k, size=n) for p, k, n in rows])
            cases.append(dict(request=request, status=status, response=response))
        manifest[key] = dict(sha256=hashlib.sha256(payload).hexdigest(), cases=cases)
    # Intended copy oracle for a single separately confirmed search result.
    manifest["selected"]["copy"] = dict(
        request=dict(file=".", copy="entry", entry=FAMILY, size="9"),
        bodyHex=b"family\x00v2".hex(),
        checksum=hashlib.sha256(b"usecloud-copy-v1\x00family\x00v2").hexdigest())
    (directory / "oracle.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    generate(Path(sys.argv[1]))
