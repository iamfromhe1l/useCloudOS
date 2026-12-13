"""One disposable disk per application and lane. Never print guest serial."""
import hashlib
import re
import secrets
import subprocess
import sys
import tempfile
from pathlib import Path

APPS = ("files", "backup", "containers")
LANES = ("clean", "update")


def checked(path, expected):
    if not re.fullmatch("[0-9a-f]{64}", expected):
        raise ValueError("missing independent SHA256")
    with path.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != expected:
            raise ValueError("input digest mismatch")


def validate(serial, identity):
    events = [line for line in serial.splitlines() if line.startswith(b"DS3_PHASE ")]
    if len(events) != 2:
        raise ValueError("expected two boot records")
    boots = set()
    for event, phase in zip(events, ("INITIAL", "VERIFY"), strict=True):
        prefix = f"DS3_PHASE {identity} {phase} ".encode()
        boot = event[len(prefix):]
        if not event.startswith(prefix) or not re.fullmatch(
            rb"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}", boot
        ) or boot in boots:
            raise ValueError("invalid phase, disk marker or boot identity")
        boots.add(boot)


def run(app, lane, image, image_sha, payload, payload_sha):
    if app not in APPS or lane not in LANES:
        raise ValueError("invalid application or lane")
    image, payload = Path(image).resolve(strict=True), Path(payload).resolve(strict=True)
    if any("," in str(p) or not p.is_file() for p in (image, payload)):
        raise ValueError("expected regular image files")
    checked(image, image_sha)
    checked(payload, payload_sha)
    identity = f"{app}:{lane}:{secrets.token_hex(32)}:{payload_sha}"
    with tempfile.TemporaryDirectory() as work:
        # One fresh overlay, retained across the guest's own systemd reboot.
        subprocess.run(["qemu-img", "create", "-q", "-f", "qcow2", "-F", "raw",
                        "-b", str(image), "guest.qcow2"], cwd=work, check=True, timeout=30)
        subprocess.run([
            "qemu-system-x86_64", "-machine", "q35", "-accel", "tcg,thread=multi",
            "-cpu", "max", "-smp", "2", "-m", "3072", "-display", "none",
            "-monitor", "none", "-nic", "none", "-serial", "file:serial.log",
            "-drive", "file=guest.qcow2,format=qcow2,if=virtio",
            "-drive", f"file={payload},format=raw,if=virtio,readonly=on",
            "-fw_cfg", "name=opt/ds3,string=" + identity,
        ], cwd=work, check=True, timeout=1200)
        validate((Path(work) / "serial.log").read_bytes(), identity)
    print(f"DS3 verified {app} {lane} and reboot")


if __name__ == "__main__":
    run(*sys.argv[1:])
