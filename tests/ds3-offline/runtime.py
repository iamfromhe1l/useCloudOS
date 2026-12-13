"""Resolve only DS3 browser tooling from the exact candidate npm lock."""
import base64
import hashlib
import io
import json
from pathlib import Path
import re
import stat
import subprocess
import sys
import tarfile

LOCK = "20b44e2f4eb1da625d2163782a1d5ae94780ee4d94ce1317e0b63608a5244804"


def closure(raw):
    if hashlib.sha256(raw).hexdigest() != LOCK:
        raise ValueError("candidate lock mismatch")
    packages = json.loads(raw)["packages"]
    selected = {}

    def visit(name, parent=""):
        path = "node_modules/" + name
        while parent:
            nested = parent + "/" + path
            if nested in packages:
                path = nested
                break
            parent = parent.rpartition("/node_modules/")[0]
        if path in selected:
            return
        entry = packages[path]
        if not (entry["resolved"].startswith("https://registry.npmjs.org/")
                and entry["integrity"].startswith("sha512-")):
            raise ValueError("unverified dependency")
        selected[path] = entry
        for dep in entry.get("dependencies", {}):
            visit(dep, path)
        for dep in entry.get("optionalDependencies", {}):
            if dep.endswith("linux-x64-gnu"):
                visit(dep, path)

    visit("vite")
    visit("@playwright/test")
    return selected


def check_plan(plan, debs):
    expected = {}
    for line in plan.splitlines():
        if line.startswith("'"):
            url, filename, size, _ = line.split()
            if not url.startswith("'https://snapshot.debian.org/") or filename in expected:
                raise ValueError("unexpected APT source or duplicate")
            expected[filename] = int(size)
    if not expected or expected != {p.name: p.stat().st_size for p in debs}:
        raise ValueError("incomplete APT closure")


def index_hashes(lines, wanted):
    found = {}
    record = {}
    for line in lines:
        if line.strip():
            key, _, value = line.partition(": ")
            if key in ("Package", "Version", "Architecture", "SHA256"):
                record[key] = value.strip()
            continue
        key = tuple(record.get(k) for k in ("Package", "Version", "Architecture"))
        if key in wanted:
            found[key] = record["SHA256"]
        record.clear()
    return found


def regular(path):
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
        raise ValueError("expected a single-link regular file")


def admit(root, profile, restic_digest=None):
    signed = root / "evidence/signed.sha256"
    regular(signed)
    if not signed.stat().st_size:
        raise ValueError("missing signed package inventory")
    restic = root / "restic"
    if profile == "files" and restic_digest is None:
        if restic.exists() or restic.is_symlink():
            raise ValueError("Files-only payload must omit Restic")
        return
    if profile != "backup" or not re.fullmatch(r"[0-9a-f]{64}", restic_digest or ""):
        raise ValueError("unknown profile or missing trusted Restic pin")
    if not restic.exists():
        raise ValueError("missing Restic binary")
    regular(restic)
    with restic.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != restic_digest:
            raise ValueError("Restic digest mismatch")
    version = subprocess.check_output([str(restic.resolve()), "version"],
                                      text=True, timeout=10)
    if not version.startswith("restic 0.20.0 "):
        raise ValueError("unexpected Restic version")


def inventory(root):
    # Derive names exclusively from the immutable tree, never from manifest input.
    files = {}

    def walk(directory):
        if not stat.S_ISDIR(directory.lstat().st_mode):
            raise ValueError("expected a directory")
        entries = list(directory.iterdir())
        if not entries:
            raise ValueError("unexpected empty directory")
        for path in entries:
            if not re.fullmatch(r"[A-Za-z0-9_+@.,:%=~-]+", path.name):
                raise ValueError("ambiguous bundle path")
            if stat.S_ISDIR(path.lstat().st_mode):
                walk(path)
            else:
                regular(path)
                with path.open("rb") as stream:
                    files[path.relative_to(root).as_posix()] = hashlib.file_digest(
                        stream, "sha256").hexdigest()

    walk(root / "offline")
    return "".join(f"{files[name]}  {name}\n" for name in sorted(files)).encode("ascii")


def verify(root, expected):
    manifest = root / "evidence/offline.sha256"
    if not stat.S_ISDIR(root.lstat().st_mode) or not stat.S_ISDIR(manifest.parent.lstat().st_mode):
        raise ValueError("invalid payload path")
    regular(manifest)
    data = manifest.read_bytes()
    if hashlib.sha256(data).hexdigest() != expected:
        raise ValueError("untrusted offline manifest")
    if data != inventory(root):
        raise ValueError("offline inventory mismatch")


def main():
    if sys.argv[1] == "admit" and len(sys.argv) in (4, 5):
        admit(Path(sys.argv[2]), sys.argv[3], *sys.argv[4:])
    elif sys.argv[1] == "verify" and len(sys.argv) == 4:
        verify(Path(sys.argv[2]), sys.argv[3])
    elif sys.argv[1] == "inventory" and len(sys.argv) == 2:
        sys.stdout.buffer.write(inventory(Path.cwd()))
    elif sys.argv[1] == "plan":
        debs = sorted(Path("offline/debs").glob("*.deb"))
        check_plan(Path("plan").read_text(), debs)
        records = {}
        for path in debs:
            fields = subprocess.check_output(["dpkg-deb", "--show",
                "--showformat=${Package}\t${Version}\t${Architecture}", path], text=True)
            if fields.split("\t")[-1] not in ("amd64", "all"):
                raise ValueError("unexpected architecture")
            records[tuple(fields.split("\t"))] = path
        if len(records) != len(debs):
            raise ValueError("duplicate package identity")
        index, = Path("offline/lists").glob("*_binary-amd64_Packages*")
        with subprocess.Popen(["/usr/lib/apt/apt-helper", "cat-file", index],
                              stdout=subprocess.PIPE, text=True) as proc:
            hashes = index_hashes(proc.stdout, records)
            if proc.wait() != 0:
                raise ValueError("unreadable signed index")
        for identity, path in records.items():
            with path.open("rb") as stream:
                digest = hashlib.file_digest(stream, "sha256").hexdigest()
            if hashes.get(identity) != digest:
                raise ValueError("deb missing from index or digest mismatch")
            print(*identity, path.name, digest, sep="\t")
    elif sys.argv[1] == "runtime":
        for path, entry in closure(Path(sys.argv[2]).read_bytes()).items():
            data = subprocess.check_output(["curl", "-fsS", "--proto", "=https",
                                             "--max-time", "90", entry["resolved"]])
            integrity = "sha512-" + base64.b64encode(hashlib.sha512(data).digest()).decode()
            if integrity != entry["integrity"]:
                raise ValueError("npm integrity mismatch")
            target = Path("offline", path)
            with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as package:
                for member in package:
                    if member.isdir():
                        continue
                    if not member.isfile() or not member.name.startswith("package/"):
                        raise ValueError("unexpected npm entry")
                    member.name = member.name.removeprefix("package/")
                    package.extract(member, target, filter="data")
            print(path, entry["version"], integrity, sep="\t")
    else:
        raise ValueError("unknown stage")


if __name__ == "__main__":
    main()
