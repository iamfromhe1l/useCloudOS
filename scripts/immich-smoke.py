"""Offline Immich smoke for an explicitly provisioned disposable VM only."""
import argparse
import hashlib
import json
import os
import platform
import re
import secrets
import shutil
import signal
import socket
import stat
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RELEASE = ROOT / "core/backend/internal/apppackage/testdata/immich-v3.4.2"
PIN = "5aa2d10768ad91b63c5eca41a6bf227b22884383d1181d9bd5ad03d518f6498c"
SERVER = "immich-server"
ML = "immich-machine-learning"
TARGETS = {"database": "/var/lib/postgresql/data", ML: "/cache", "redis": None, SERVER: "/data"}
LABEL = "io.usecloud.disposable.immich"
SOCKET = Path("/run/docker.sock")
MARKER = Path("/run/usecloud-immich-smoke")
ID = re.compile("[0-9a-f]{64}")
SAFE_PATH = "/usr/bin:/bin"


class Blocked(Exception):
    pass


def require(ok, reason):
    if not ok:
        raise Blocked(reason)


def pins():
    raw = (RELEASE / "candidate.yaml").read_bytes()
    require(hashlib.sha256(raw).hexdigest() == PIN, "candidate changed")
    # Only extract the four literal references after checking exact bytes.
    images = dict(re.findall(r"^      - id: ([a-z-]+)\n        image: (\S+@sha256:[0-9a-f]{64})$",
                             raw.decode(), re.M))
    require(images.keys() == TARGETS.keys(), "unexpected service set")
    result = {}
    for name, image in images.items():
        leaf = (RELEASE / (name + ".manifest.json")).read_bytes()
        require(image.endswith("@" + "sha256:" + hashlib.sha256(leaf).hexdigest()), "manifest drift")
        result[name] = (image, json.loads(leaf)["config"]["digest"])
    return result


def local_gate(guest, work):
    require(platform.system() == "Linux" and platform.machine() == "x86_64", "Linux amd64 required")
    require(re.fullmatch(r"immich-smoke-[a-f0-9]{12}", guest) and guest == socket.gethostname(),
            "disposable guest identity required")
    require(os.geteuid() != 0, "run as the unprivileged guest operator")
    require(set(os.environ) <= {"PATH", "LANG", "LC_ALL", "LC_CTYPE"}, "use a clean environment")
    require(not any(os.path.lexists(p) for p in ("/data", "/etc/usecloud", "/var/lib/usecloud",
            "/srv/family", "/.dockerenv", "/run/.containerenv")), "production or container marker")
    require(subprocess.run(["/usr/bin/systemd-detect-virt", "--vm", "--quiet"],
                           env={"PATH": SAFE_PATH}, timeout=5).returncode == 0, "VM required")
    require(work.parent == Path("/tmp") and re.fullmatch(r"immich-smoke-[a-zA-Z0-9_-]{6,64}", work.name)
            and work.resolve(strict=True) == work and not work.is_mount(), "unsafe scratch path")
    meta = work.lstat()
    require(stat.S_ISDIR(meta.st_mode) and stat.S_IMODE(meta.st_mode) == 0o700
            and meta.st_uid == os.geteuid() and not any(work.iterdir()), "private empty scratch required")
    require(SOCKET.resolve(strict=True) == SOCKET and SOCKET.is_socket() and SOCKET.stat().st_uid == 0,
            "local root-owned Docker socket required")
    m = MARKER.lstat()
    require(stat.S_ISREG(m.st_mode) and m.st_uid == 0 and stat.S_IMODE(m.st_mode) == 0o444
            and m.st_nlink == 1 and m.st_size < 256, "invalid VM lease")
    boot = Path("/proc/sys/kernel/random/boot_id").read_text().strip()
    lease = MARKER.read_text().split()
    require(len(lease) == 3 and lease[:2] == [guest, boot], "missing current boot lease")
    fs = subprocess.check_output(["/usr/bin/findmnt", "-n", "-o", "FSTYPE", "-T", "/var/lib/docker"],
                                 env={"PATH": SAFE_PATH}, timeout=5, text=True, stderr=subprocess.DEVNULL)
    require(fs.strip() in ("ext4", "xfs", "btrfs"), "local Docker storage required")
    flags = [set(line.split()) for line in Path("/proc/cpuinfo").read_text().splitlines()
             if line.startswith("flags")]
    v2 = set("cx16 lahf_lm popcnt pni ssse3 sse4_1 sse4_2".split())
    require(flags and all(v2 <= cpu for cpu in flags), "x86-64-v2 required")
    return lease[2]


def client(work):
    def docker(*args, data=None):
        result = subprocess.run(["/usr/bin/docker", "--config", str(work), "--host",
                                 "unix://" + str(SOCKET), *args], input=data or "", text=True,
                                capture_output=True, timeout=45, cwd=work,
                                env={"PATH": SAFE_PATH, "HOME": str(work)})
        # Never include stderr, container logs, environment or credentials in reports.
        require(result.returncode == 0, "Docker check failed: " + args[0])
        return result.stdout.strip()
    return docker


def inspect(docker, kind, ident, field):
    return json.loads(docker(kind, "inspect", "--format", "{{json ." + field + "}}", ident))


def preflight(docker, images, engine_id, free=None):
    free = free or shutil.disk_usage
    cli = docker("version", "--format", "{{.Client.Version}}")
    require(int(cli.split(".")[0]) >= 29, "Docker CLI 29+ required")
    # Limit output to inventory fields. Do not read proxy or registry configuration.
    fields = ("ID", "OSType", "Architecture", "ServerVersion", "NCPU", "MemTotal",
              "DockerRootDir", "Containers", "Swarm.LocalNodeState")
    fmt = "[" + ",".join("{{json ." + key + "}}" for key in fields) + "]"
    info = dict(zip(fields, json.loads(docker("info", "--format", fmt)), strict=True))
    require(engine_id and info["ID"] == engine_id, "different Docker Engine")
    require(info["OSType"] == "linux" and info["Architecture"] in ("x86_64", "amd64")
            and int(info["ServerVersion"].split(".")[0]) >= 29, "Docker 29+ Linux amd64 required")
    require(info["NCPU"] >= 2 and info["MemTotal"] >= 6 * 1024**3, "need two CPUs and 6 GiB")
    require(info["DockerRootDir"] == "/var/lib/docker" and free("/var/lib/docker").free >= 12 * 1024**3,
            "need 12 GiB free on local Docker storage")
    require(info["Swarm.LocalNodeState"] == "inactive" and info["Containers"] == 0
            and not docker("volume", "ls", "-q")
            and set(docker("network", "ls", "--format", "{{.Name}}").splitlines()) == {"bridge", "host", "none"},
            "dedicated empty Engine required")
    for name, (ref, config) in images.items():
        require(inspect(docker, "image", ref, "Id") == config, "missing or wrong cached image: " + name)


def settings(name, password):
    if name == "database":
        return ("POSTGRES_USER=postgres\nPOSTGRES_DB=immich\nPOSTGRES_INITDB_ARGS=--data-checksums\n"
                f"POSTGRES_PASSWORD={password}\n")
    if name == SERVER:
        return ("DB_USERNAME=postgres\nDB_DATABASE_NAME=immich\nDB_HOSTNAME=database\nDB_PORT=5432\n"
                f"REDIS_HOSTNAME=redis\nREDIS_PORT=6379\nIMMICH_VERSION=v3.4.2\nDB_PASSWORD={password}\n")
    return "MACHINE_LEARNING_MODEL_REVISION=v2\n" if name == ML else ""


def verify_container(docker, cid, target, volumes, networks):
    def get(field):
        return inspect(docker, "container", cid, field)
    require(not get("HostConfig.PortBindings") and not get("HostConfig.PublishAllPorts"),
            "host publication forbidden")
    if networks:
        actual = get("NetworkSettings.Networks")
        require({name: endpoint["NetworkID"] for name, endpoint in actual.items()} == networks,
                "unexpected network membership")
    mounts = get("Mounts")
    if target is None:
        require(all(m["Type"] == "tmpfs" and m["Destination"] == "/data" for m in mounts),
                "unexpected queue storage")
        return
    require(len(mounts) == 1, "unexpected mount count")
    mount = mounts[0]
    require(mount["Type"] == "volume" and mount["Driver"] == "local" and mount["RW"]
            and mount["Destination"] == target and ID.fullmatch(mount["Name"])
            and mount["Name"] not in volumes, "non-private data volume")
    volumes.add(mount["Name"])


def ready(docker, cid):
    deadline = time.monotonic() + 180
    while time.monotonic() < deadline:
        require(inspect(docker, "container", cid, "State.Running"), "service exited")
        health = inspect(docker, "container", cid, "State.Health.Status")
        if health == "healthy":
            return
        require(health == "starting", "missing or failed health check")
        time.sleep(2)
    raise Blocked("readiness timeout")


def cleanup(docker, owned, token):
    failures = []
    for kind, ident in reversed(owned):
        try:
            field = "Config.Labels" if kind == "container" else "Labels"
            labels = inspect(docker, kind, ident, field)
            require(labels.get(LABEL) == token, "ownership changed")
            flags = ["-f", "-v"] if kind == "container" else []
            docker(kind, "rm", *flags, ident)
        except (Blocked, OSError, ValueError, AttributeError, subprocess.TimeoutExpired):
            failures.append(ident[:12])
    require(not failures, "cleanup incomplete, discard VM: " + ", ".join(failures))


def smoke(docker, images):
    token = secrets.token_hex(16)
    password = secrets.token_hex(32)
    owned, volumes, networks, ids, net_ids = [], set(), {}, {}, {}

    def create(kind, *args, data=None):
        ident = docker(kind, "create", "--label", LABEL + "=" + token, *args, data=data)
        require(ID.fullmatch(ident), "ambiguous resource ID, discard VM")
        owned.append((kind, ident))
        return ident

    try:
        for name in TARGETS:
            if name != SERVER:
                net = "smoke-" + token + "-" + name
                nid = create("network", "--internal", "--driver", "bridge", "--opt",
                             "com.docker.network.bridge.gateway_mode_ipv4=isolated", net)
                require(inspect(docker, "network", nid, "Internal") is True
                        and inspect(docker, "network", nid, "EnableIPv6") is False
                        and inspect(docker, "network", nid, "Options").get(
                            "com.docker.network.bridge.gateway_mode_ipv4") == "isolated",
                        "unverified private network")
                networks[name] = net
                net_ids[net] = nid
        for name, target in TARGETS.items():
            attached = list(networks.values()) if name == SERVER else [networks[name]]
            args = ["--pull=never", "--restart=no", "--security-opt=no-new-privileges",
                    "--cap-drop=NET_RAW", "--log-driver=none", "--env-file=/dev/stdin"]
            for net in attached:
                args.append("--network=name=" + net + ",alias=" + name)
            if target:
                args += ["--mount", "type=volume,target=" + target]
            if name == "database":
                args.append("--shm-size=128m")
            if name == "redis":
                args += ["--tmpfs", "/data", "--health-cmd", "redis-cli ping | grep -q PONG"]
            cid = create("container", *args, images[name][0], data=settings(name, password))
            ids[name] = cid
            expected_volumes = volumes.copy()
            verify_container(docker, cid, target, expected_volumes, None)
            docker("container", "start", cid)
            verify_container(docker, cid, target, volumes, {net: net_ids[net] for net in attached})
            require(volumes == expected_volumes, "volume changed during start")
            ready(docker, cid)
        for cid in ids.values():
            ready(docker, cid)
        # Only the server container's IPv4 loopback. No host bind or redirects.
        reply = docker("container", "exec", ids[SERVER], "curl", "-q", "--noproxy", "*",
                       "-fsS", "--max-time", "3", "--write-out", ":%{http_code}", "http://127.0.0.1:2283/api/server/ping")
        require(reply.endswith(":200") and json.loads(reply[:-4]) == {"res": "pong"}, "unexpected Immich ping")
    finally:
        cleanup(docker, owned, token)


def main():
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument("--guest", required=True)
    parser.add_argument("--scratch", type=Path, required=True)
    parser.add_argument("--run-disposable", action="store_true")
    args = parser.parse_args()
    images = pins()
    engine_id = local_gate(args.guest, args.scratch)
    docker = client(args.scratch)
    preflight(docker, images, engine_id)
    if args.run_disposable:
        signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))
        smoke(docker, images)
        print("PASS: private service health, loopback pong and scoped cleanup")
    else:
        print("PASS: read-only preflight only. No services started.")


if __name__ == "__main__":
    try:
        main()
    except Blocked as exc:
        sys.exit("BLOCKED: " + str(exc))
    except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError):
        sys.exit("BLOCKED: missing or invalid evidence. Discard the VM after any attempted run.")
