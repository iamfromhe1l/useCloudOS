#!/usr/bin/env python3
"""Check a disposable Core guest through its loopback HTTP listener."""

import http.client
import json
import re
import sys

MAX_BODY = 4096
HOST = "127.0.0.1"
TIMEOUT = 2


def fail(message):
    print(f"FAIL: {message}", file=sys.stderr)
    sys.exit(1)


def parse_args(argv):
    if len(argv) not in (3, 4):
        fail("usage: core-build-check.py EXPECTED_VERSION EXPECTED_COMMIT [PORT]")
    version, commit = argv[1], argv[2]
    if not version.strip() or len(version) > 64 or not all(c.isprintable() for c in version):
        fail("invalid expected version")
    if not re.fullmatch(r"[0-9a-fA-F]{7,40}", commit):
        fail("invalid expected commit")
    port = 8080
    if len(argv) == 4:
        if not re.fullmatch(r"[0-9]{1,5}", argv[3]):
            fail("invalid port")
        port = int(argv[3])
        if not 1 <= port <= 65535:
            fail("invalid port")
    return version, commit.lower(), port


def fetch_json(conn, path):
    conn.request("GET", path, headers={"Host": HOST})
    with conn.getresponse() as response:
        if response.status != 200:
            fail(f"unexpected status for {path}")
        body = response.read(MAX_BODY + 1)
    if len(body) > MAX_BODY:
        fail(f"response too large for {path}")
    try:
        data = json.loads(body.decode("utf-8"))
    except (ValueError, RecursionError):
        fail(f"invalid JSON for {path}")
    if not isinstance(data, dict):
        fail(f"unexpected JSON for {path}")
    return data


def main(argv):
    version, commit, port = parse_args(argv)
    conn = http.client.HTTPConnection(HOST, port, timeout=TIMEOUT)
    try:
        health = fetch_json(conn, "/api/v1/health")
        if health.get("status") != "ok":
            fail("health status mismatch")
        info = fetch_json(conn, "/api/v1/version")
    except (OSError, http.client.HTTPException):
        fail("request failed")
    finally:
        conn.close()
    got_version = info.get("version")
    got_commit = info.get("commit")
    if not isinstance(got_version, str) or got_version != version:
        fail("version mismatch")
    if not isinstance(got_commit, str) or got_commit.lower() != commit:
        fail("commit mismatch")
    print("OK")


if __name__ == "__main__":
    main(sys.argv)
