"""Synthetic host checks. CORE_BETA_BUILD=1 also builds twice from local Git."""
import contextlib
import importlib.util
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

tool = Path(__file__).with_name("core-beta.py")
spec = importlib.util.spec_from_file_location("beta", tool)
beta = importlib.util.module_from_spec(spec)
spec.loader.exec_module(beta)


HEADER = "sl local_address rem_address st tx_queue rx_queue tr tm->when retrnsmt uid timeout inode\n"


def socket_row(width):
    return ("0: " + "0"*width + ":1F90 " + "0"*width +
            ":0000 0A 00000000:00000000 00:00000000 00000000 0 0 42\n")


class Rehearsal(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        fs = patch.object(beta.os, "statvfs")
        self.addCleanup(fs.stop)
        self.fs = fs.start().return_value
        self.fs.f_flag = 0
        self.fs.f_bavail = 100000
        self.fs.f_frsize = 4096
        self.package = "systemd|amd64|install ok installed|257\npostgresql-17|amd64|install ok installed|17"
        self.info = {"version": "1.0", "architecture": "amd64"}
        self.write("usr/lib/os-release", 'ID=debian\nVERSION_ID="13"\n')
        self.write("proc/1/comm", "systemd\n")
        for name in ("tcp", "tcp6"):
            self.write("proc/net/" + name, HEADER)
        self.write("etc/usecloudos-core-fixture.env", "DO_NOT_DISCLOSE")
        for directory in ("run/systemd/system", "var/lib"):
            (self.root / directory).mkdir(parents=True)

    def write(self, name, body):
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(body)

    def check(self):
        return beta.plan(self.info, beta.observe(self.root, self.package, "x86_64"))

    def installed(self, version):
        self.package += f"\n{beta.PACKAGE}|amd64|install ok installed|{version}"
        for key in ("FIXTURE_BINARY", "FIXTURE_METADATA", "FIXTURE_UNIT"):
            self.write(beta.STAGE[key], "fixture")

    def test_fresh(self):
        self.assertEqual(self.check(), dict(candidate="fresh", blockers=[], dry_run=True,
                                           install_authorized=False, runtime_verified=False))
        self.write("var/lib/usecloudos-core-fixture/state", "data")
        self.assertIn("existing-state", self.check()["blockers"])

    def test_upgrade(self):
        self.installed("1.0~rc1")
        self.assertEqual(self.check()["candidate"], "upgrade")
        self.assertEqual(self.check()["blockers"], [])
        for version in ("1.0~rc1", "0.9"):
            self.info["version"] = version
            self.assertIn("not-an-upgrade", self.check()["blockers"])
        (self.root / beta.STAGE["FIXTURE_BINARY"]).unlink()
        self.assertIn("incomplete-install", self.check()["blockers"])

    def test_legacy_conflict_and_port(self):
        self.write("usr/local/bin/cloud-core", "private")
        self.write("proc/net/tcp6", HEADER.replace("rem_", "remote_") + socket_row(32))
        self.assertEqual(self.check()["blockers"], ["existing-install-or-override", "port-8080-in-use"])

    def test_invalid_socket_rows(self):
        for name, width in (("tcp", 8), ("tcp6", 32)):
            row = socket_row(width)
            for invalid in (row.replace("0A", "ZZ"), row.replace("0A", "FF"),
                            row.replace(":1F90", "0:1F90"), row.replace(":0000 ", ":XX00 "),
                            row.rstrip(), row.split(" 0A")[0] + " 0A\n"):
                with self.subTest(name=name, invalid=invalid), self.assertRaises(ValueError):
                    self.write("proc/net/" + name, HEADER + invalid)
                    self.check()
            self.write("proc/net/" + name, HEADER + row)
            self.assertIn("port-8080-in-use", self.check()["blockers"])
            self.write("proc/net/" + name, HEADER)

    def test_redirected_package_parent(self):
        for directory in ("usr/lib/usecloudos-core-fixture", "usr/lib/systemd"):
            with self.subTest(directory=directory):
                link = self.root / directory
                link.symlink_to(self.root / "var/lib")
                with self.assertRaises(ValueError):
                    self.check()
                link.unlink()

    def test_destination_space(self):
        unit_dir = self.root / "usr/lib/systemd/system"
        unit_dir.mkdir(parents=True)
        def space(fd):
            if isinstance(fd, int) and os.path.samestat(os.fstat(fd), unit_dir.stat()):
                return os.statvfs_result((4096, 4096, 0, 0, 0, 0, 0, 0, 0, 255))
            return self.fs
        with patch.object(beta.os, "statvfs", side_effect=space):
            self.assertIn("space-below-staging-reserve", self.check()["blockers"])

    def test_dynamic_user(self):
        self.installed("0.9")
        name = "usecloudos-core-fixture"
        link = self.root / "var/lib" / name
        link.symlink_to("private/" + name)
        self.assertIn("private-state-unconfirmed", self.check()["blockers"])
        target = link.parent / "private" / name
        target.mkdir(parents=True)
        self.assertEqual(self.check()["blockers"], [])
        link.unlink()
        link.symlink_to("/var/lib/private/" + name)
        self.assertEqual(self.check()["blockers"], [])
        target.rmdir()
        target.symlink_to(self.root)
        with self.assertRaises(ValueError):
            self.check()

    def test_private_parent_redirect(self):
        self.installed("0.9")
        parent = self.root / "var/lib"
        (parent / "private").symlink_to(self.root)
        (parent / "usecloudos-core-fixture").symlink_to("private/usecloudos-core-fixture")
        with self.assertRaises(ValueError):
            self.check()

    def test_unreadable_inventory(self):
        self.write("proc/net/tcp", "sl local_address\n0: malformed")
        with self.assertRaises(ValueError):
            self.check()

    def test_host_mismatch(self):
        self.info["architecture"] = "arm64"
        self.write("usr/lib/os-release", "ID=debian\nVERSION_ID=12")
        self.write("proc/1/comm", "init")
        self.package = self.package.splitlines()[0]
        self.fs.f_bavail = 0
        self.assertEqual(self.check()["blockers"], sorted([
                "not-debian-13", "systemd-inactive", "postgresql-17-dependency",
                "package-architecture", "space-below-staging-reserve"]))

    def test_state_link(self):
        (self.root / "var/lib/usecloudos-core-fixture").symlink_to(self.root)
        with self.assertRaises(ValueError):
            self.check()

    @unittest.skipUnless(os.getenv("CORE_BETA_BUILD") == "1", "requires cached Go modules")
    def test_cli(self):
        def cli(*args, success=True):
            proc = subprocess.run([sys.executable, tool, *args], capture_output=True, timeout=800)
            if success:
                self.assertEqual(proc.returncode, 0, proc.stderr)
                return json.loads(proc.stdout)
            self.assertEqual(proc.returncode, 1)
            self.assertEqual(proc.stdout, b"")
            self.assertNotIn(bytes(self.root), proc.stderr)

        a, b = self.root / "first", self.root / "second"
        args = ("--version", "1.0", "--architecture", "amd64")
        report = cli("build", a, *args)
        self.assertEqual(report, cli("build", b, *args))
        self.assertEqual(report["optional_apps"], [])
        cli("build", a, *args, success=False)
        pin = ("--manifest-sha256", report["manifest_sha256"])
        self.assertFalse(cli("verify", a, *pin)["signed"])
        extra = a / "extra"
        extra.touch()
        cli("verify", a, *pin, success=False)
        extra.unlink()
        cli("verify", a, pin[0], "0"*64, success=False)
        # Exercise preflight dispatch without reading host state.
        actual = beta.observe
        observed = actual(self.root, self.package, "x86_64")
        output = io.StringIO()
        with patch.object(beta, "observe", return_value=observed), patch.object(beta, "run"), \
                patch.object(sys, "argv", ["beta", "preflight", str(a), *pin]), \
                contextlib.redirect_stdout(output):
            self.assertEqual(beta.main(), 0)
        self.assertEqual(json.loads(output.getvalue())["candidate"], "fresh")
        self.assertNotIn("DO_NOT_DISCLOSE", output.getvalue())
        package, = a.glob("*.deb")
        with package.open("ab") as stream:
            stream.write(b"trailing")
        cli("verify", a, *pin, success=False)
        package.unlink()
        package.symlink_to(b / package.name)
        cli("verify", a, *pin, success=False)
        manifest = b / "manifest.json"
        info = json.loads(manifest.read_bytes())
        info["binary_sha256"] = "0"*64
        manifest.write_bytes(beta.encode(info))
        cli("verify", b, pin[0], beta.digest(manifest.read_bytes()), success=False)


if __name__ == "__main__":
    unittest.main()
