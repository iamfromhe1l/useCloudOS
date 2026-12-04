#!/usr/bin/env python3
"""Read-only layout inspector for a disposable Debian package installation tree.

Not an installer. Reads metadata only (lstat); never follows symlinks,
never reads file contents, creates nothing, and performs no writes,
execution, service controls, or network activity. Reports whether a fresh
package-layout conflicts exist under the given root, or refuses
conservatively when existing artifacts or ambiguous layouts are found.
"""

import argparse
import os
import sys

# Artifacts whose presence means the tree is not a fresh layout.
ARTIFACTS = (
    "usr/local/bin/cloud-core",
    "usr/bin/cloud-core",
    "etc/systemd/system/cloud-core.service",
    "etc/systemd/system/cloud-core.service.d",
    "usr/lib/systemd/system/cloud-core.service",
)


class Refuse(Exception):
    """Raised when the layout must be refused."""


DIR_FLAGS = os.O_DIRECTORY | os.O_NOFOLLOW | os.O_RDONLY


def open_root(root):
    # Reject aliases (including // and ..) before opening any directories.
    parts = root.split("/")
    if len(parts) < 2 or parts[0] or any(p in ("", ".", "..") for p in parts[1:]):
        raise Refuse("--root must be an absolute non-root test directory without aliases")
    fd = os.open("/", DIR_FLAGS)
    try:
        for part in parts[1:]:
            next_fd = os.open(part, DIR_FLAGS, dir_fd=fd)
            os.close(fd)
            fd = next_fd
        return fd
    except BaseException:
        os.close(fd)
        raise


def present(root_fd, relative):
    fd = os.dup(root_fd)
    try:
        *parents, name = relative.split("/")
        for parent in parents:
            next_fd = os.open(parent, DIR_FLAGS, dir_fd=fd)
            os.close(fd)
            fd = next_fd
        os.stat(name, dir_fd=fd, follow_symlinks=False)
        return True
    except FileNotFoundError:
        return False
    except OSError as exc:
        raise Refuse(f"cannot inspect layout at {relative}") from exc
    finally:
        os.close(fd)


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="Read-only inspector for a disposable Debian package "
                    "installation tree (not an installer).")
    parser.add_argument("--root", required=True,
                        help="absolute path to the disposable test directory")
    args = parser.parse_args(argv)

    try:
        try:
            fd = open_root(args.root)
        except OSError as exc:
            raise Refuse("test root cannot be opened without following links") from exc
        try:
            for path in ARTIFACTS:
                if present(fd, path):
                    raise Refuse(f"existing artifact: {path}")
        finally:
            os.close(fd)
    except Refuse as exc:
        print(f"refused: {exc}", file=sys.stderr)
        return 1

    print("ok: no known Core package layout conflicts detected")
    return 0


if __name__ == "__main__":
    sys.exit(main())
