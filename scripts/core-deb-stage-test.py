#!/usr/bin/env python3
"""CLI regression tests for scripts/core-deb-stage.py.

These tests exercise only the command-line interface of the sibling
script core-deb-stage.py. All artifacts are local disposable synthetic
fixtures; nothing is installed, executed, or fetched over the network.
The synthetic ELF bytes are used purely as package input data and are
never evidence that the actual Core runs.
"""

import io
import os
import shutil
import struct
import subprocess
import sys
import tarfile
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(HERE, "core-deb-stage.py")
DPKG_DEB = shutil.which("dpkg-deb")
VERSION = "0.1.0~stage1"
PKG_NAME = "usecloudos-core-stage"
DEB_NAME = "%s_%s_amd64.deb" % (PKG_NAME, VERSION)
TIMEOUT = 60


def make_elf64():
    """Return bytes of a minimal ELF64 little-endian header fixture."""
    ident = b"\x7fELF" + bytes([2, 1, 1, 0]) + bytes(8)
    # e_type=2 (EXEC), e_machine=62 (EM_X86_64), e_version=1,
    # e_ehsize=64, everything else zero.
    header = struct.pack(
        "<HHIQQQIHHHHHH",
        2,      # e_type
        62,     # e_machine
        1,      # e_version
        0,      # e_entry
        0,      # e_phoff
        0,      # e_shoff
        0,      # e_flags
        64,     # e_ehsize
        0, 0, 0, 0, 0,
    )
    data = ident + header
    assert len(data) == 64
    return data


class CoreDebStageTest(unittest.TestCase):
    """Tests that do not require dpkg-deb."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.dir = self.tmp.name

    def path(self, *parts):
        return os.path.join(self.dir, *parts)

    def write_binary(self, data=None, mode=0o755, name="fixture-bin"):
        path = self.path(name)
        with open(path, "wb") as f:
            f.write(make_elf64() if data is None else data)
        os.chmod(path, mode)
        return path

    def run_cli(self, binary, version, output, *extra):
        argv = [
            sys.executable, SCRIPT,
            "--binary", binary,
            "--version", version,
            "--output", output,
            *extra,
        ]
        return subprocess.run(
            argv, capture_output=True, text=True, timeout=TIMEOUT,
        )

    def assert_no_output_created(self, output):
        self.assertFalse(
            os.path.lexists(output),
            "invalid input must not create the output directory",
        )

    def test_missing_binary_fails(self):
        out = self.path("out")
        proc = self.run_cli(self.path("absent"), VERSION, out)
        self.assertNotEqual(proc.returncode, 0)
        self.assert_no_output_created(out)

    def test_symlink_input_fails(self):
        real = self.write_binary()
        link = self.path("link-bin")
        os.symlink(real, link)
        out = self.path("out")
        proc = self.run_cli(link, VERSION, out)
        self.assertNotEqual(proc.returncode, 0)
        self.assert_no_output_created(out)

    def test_non_executable_fails(self):
        binary = self.write_binary(mode=0o644)
        out = self.path("out")
        proc = self.run_cli(binary, VERSION, out)
        self.assertNotEqual(proc.returncode, 0)
        self.assert_no_output_created(out)

    def test_wrong_machine_fails(self):
        data = bytearray(make_elf64())
        struct.pack_into("<H", data, 18, 183)  # EM_AARCH64, not x86_64
        binary = self.write_binary(bytes(data))
        out = self.path("out")
        proc = self.run_cli(binary, VERSION, out)
        self.assertNotEqual(proc.returncode, 0)
        self.assert_no_output_created(out)

    def test_declared_architecture_mismatch_leaves_no_output(self):
        for declared, machine in (("amd64", 183), ("arm64", 62)):
            with self.subTest(declared=declared):
                data = bytearray(make_elf64())
                struct.pack_into("<H", data, 18, machine)
                binary = self.write_binary(bytes(data), name=f"{declared}-wrong")
                output = self.path(f"{declared}-out")
                proc = self.run_cli(binary, VERSION, output, "--architecture", declared)
                self.assertNotEqual(proc.returncode, 0)
                self.assertIn(f"does not match declared --architecture {declared}", proc.stderr)
                self.assert_no_output_created(output)

    @unittest.skipUnless(DPKG_DEB, "dpkg-deb not available")
    def test_arm64_package_filename_and_control_match_elf(self):
        data = bytearray(make_elf64())
        struct.pack_into("<H", data, 18, 183)
        binary = self.write_binary(bytes(data), name="name-does-not-determine-architecture")
        for pkg, args in (
            (PKG_NAME, ()),
            ("usecloudos-core-systemd-fixture", ("--fixture-service",)),
        ):
            with self.subTest(package=pkg):
                output = self.path(pkg)
                proc = self.run_cli(binary, VERSION, output, "--architecture", "arm64", *args)
                self.assertEqual(proc.returncode, 0, proc.stderr)
                filename = f"{pkg}_{VERSION}_arm64.deb"
                self.assertEqual(os.listdir(output), [filename])
                archive = os.path.join(output, filename)
                self.assertEqual(self.deb_field(archive, "Architecture"), "arm64")
                self.assertEqual(self.deb_field(archive, "Package"), pkg)

    def test_non_elf_fails(self):
        binary = self.write_binary(b"not an elf at all\x00\x01")
        out = self.path("out")
        proc = self.run_cli(binary, VERSION, out)
        self.assertNotEqual(proc.returncode, 0)
        self.assert_no_output_created(out)

    def test_version_with_epoch_fails(self):
        binary = self.write_binary()
        out = self.path("out")
        proc = self.run_cli(binary, "1:0.1", out)
        self.assertNotEqual(proc.returncode, 0)
        self.assert_no_output_created(out)

    def test_version_with_newline_fails(self):
        binary = self.write_binary()
        out = self.path("out")
        proc = self.run_cli(binary, "0.1.0\n", out)
        self.assertNotEqual(proc.returncode, 0)
        self.assert_no_output_created(out)

    def test_missing_parent_fails(self):
        binary = self.write_binary()
        out = self.path("missing", "out")
        proc = self.run_cli(binary, VERSION, out)
        self.assertNotEqual(proc.returncode, 0)
        self.assert_no_output_created(out)

    def test_preexisting_output_left_unchanged(self):
        binary = self.write_binary()
        out = self.path("out")
        os.makedirs(out)
        sentinel = os.path.join(out, "sentinel")
        payload = b"do-not-touch"
        with open(sentinel, "wb") as f:
            f.write(payload)
        before = sorted(os.listdir(out))
        proc = self.run_cli(binary, VERSION, out)
        self.assertNotEqual(proc.returncode, 0)
        self.assertEqual(sorted(os.listdir(out)), before)
        with open(sentinel, "rb") as f:
            self.assertEqual(f.read(), payload)


    @unittest.skipUnless(DPKG_DEB, "dpkg-deb not available")
    def test_package(self):
        self.check_package()

    def build(self):
        binary = self.write_binary()
        out = self.path("out")
        proc = self.run_cli(binary, VERSION, out)
        self.assertEqual(
            proc.returncode, 0,
            "expected success, stderr: %s" % proc.stderr,
        )
        deb = os.path.join(out, DEB_NAME)
        self.assertTrue(os.path.isfile(deb), "expected %s" % DEB_NAME)
        self.assertEqual(os.listdir(out), [DEB_NAME])
        return deb

    def deb_field(self, deb, field):
        out = subprocess.check_output(
            [DPKG_DEB, "-f", deb, field],
            timeout=TIMEOUT,
        )
        return out.decode("utf-8", "strict").strip()

    def package_tar(self, option, deb):
        content = subprocess.check_output([DPKG_DEB, option, deb], timeout=TIMEOUT)
        return tarfile.open(fileobj=io.BytesIO(content), mode="r:")

    def check_package(self):
        deb = self.build()
        self.assertEqual(self.deb_field(deb, "Package"), PKG_NAME)
        self.assertEqual(self.deb_field(deb, "Version"), VERSION)
        self.assertEqual(self.deb_field(deb, "Architecture"), "amd64")

        with self.package_tar("--ctrl-tarfile", deb) as tf:
            members = [m for m in tf.getmembers() if not m.isdir()]
            self.assertTrue(all(m.isfile() for m in members))
            names = sorted(m.name.lstrip("./") for m in members)
            self.assertEqual(names, ["control"])
            cf = tf.extractfile(members[0])
            text = cf.read().decode("utf-8", "strict")
            self.assertIn("Package: %s" % PKG_NAME, text)
            self.assertIn("Version: %s" % VERSION, text)
            self.assertIn("Architecture: amd64", text)

        with self.package_tar("--fsys-tarfile", deb) as tf:
            files = [m for m in tf.getmembers() if not m.isdir()]
            self.assertEqual(len(files), 1)
            member = files[0]
            self.assertEqual(member.name.lstrip("./"), "usr/bin/cloud-core")
            self.assertTrue(member.isfile())
            self.assertEqual(member.uid, 0)
            self.assertEqual(member.gid, 0)
            self.assertEqual(member.mode & 0o777, 0o755)
            with open(self.path("fixture-bin"), "rb") as f:
                expected = f.read()
            extracted = tf.extractfile(member).read()
            self.assertEqual(extracted, expected)


    @unittest.skipUnless(DPKG_DEB, "dpkg-deb not available")
    def test_service_fixture_isolated_and_opt_in(self):
        binary = self.write_binary()
        output = self.path("fixture-out")
        result = subprocess.run(
            [sys.executable, SCRIPT, "--binary", binary, "--version", VERSION,
             "--output", output, "--fixture-service"],
            capture_output=True, timeout=TIMEOUT,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        package = "usecloudos-core-systemd-fixture"
        archive = os.path.join(output, f"{package}_{VERSION}_amd64.deb")
        self.assertEqual(self.deb_field(archive, "Package"), package)
        with self.package_tar("--ctrl-tarfile", archive) as tf:
            self.assertEqual([m.name for m in tf if not m.isdir()], ["./control"])
        with self.package_tar("--fsys-tarfile", archive) as tf:
            members = {m.name: m for m in tf if not m.isdir()}
            executable = "./usr/lib/usecloudos-core-fixture/cloud-core"
            unit = "./usr/lib/systemd/system/usecloudos-core-fixture.service"
            self.assertEqual(set(members), {executable, unit})
            for name, mode in ((executable, 0o755), (unit, 0o644)):
                member = members[name]
                self.assertTrue(member.isfile())
                self.assertEqual((member.uid, member.gid, member.mode), (0, 0, mode))
            self.assertEqual(tf.extractfile(members[executable]).read(), make_elf64())
            data = tf.extractfile(members[unit]).read().decode()
            self.assertIn("ExecStart=" + executable[1:] + "\n", data)
            self.assertIn("DynamicUser=yes\n", data)
            self.assertIn("CLOUD_CORE_ADDR=127.0.0.1:8080\n", data)
            self.assertIn("EnvironmentFile=/etc/usecloudos-core-fixture.env\n", data)
            self.assertNotIn("[Install]", data)


    def test_metadata_requires_service_fixture(self):
        binary = self.write_binary()
        output = self.path("out")
        proc = self.run_cli(binary, VERSION, output, "--fixture-build-commit", "a" * 40)
        self.assertNotEqual(proc.returncode, 0)
        self.assertIn("requires --fixture-service", proc.stderr)
        self.assert_no_output_created(output)

    def test_invalid_metadata_commit_does_not_stage(self):
        binary = self.write_binary()
        for commit in ("a" * 39, "A" * 40, "z" * 40, "a" * 40 + "\n"):
            with self.subTest(commit=commit):
                output = self.path("out")
                proc = self.run_cli(
                    binary, VERSION, output, "--fixture-service", "--fixture-build-commit", commit,
                )
                self.assertNotEqual(proc.returncode, 0)
                self.assertIn("invalid fixture build commit", proc.stderr)
                self.assert_no_output_created(output)

    @unittest.skipUnless(DPKG_DEB, "dpkg-deb not available")
    def test_metadata_adds_only_package_owned_record(self):
        binary = self.write_binary()
        package = f"usecloudos-core-systemd-fixture_{VERSION}_amd64.deb"
        commit = "a" * 40
        manifest = "./usr/lib/usecloudos-core-fixture/package-build.json"
        archives = []
        for name, options in (("plain", ()), ("metadata", ("--fixture-build-commit", commit))):
            output = self.path(name)
            proc = self.run_cli(binary, VERSION, output, "--fixture-service", *options)
            self.assertEqual(proc.returncode, 0, proc.stderr)
            archives.append(os.path.join(output, package))

        def contents(archive, option):
            with self.package_tar(option, archive) as tf:
                return {
                    m.name: ((m.uid, m.gid, m.mode), tf.extractfile(m).read())
                    for m in tf if m.isfile()
                }

        plain, opted_in = archives
        self.assertEqual(contents(plain, "--ctrl-tarfile"), contents(opted_in, "--ctrl-tarfile"))
        baseline = contents(plain, "--fsys-tarfile")
        actual = contents(opted_in, "--fsys-tarfile")
        self.assertNotIn(manifest, baseline)
        expected = f'{{"commit":"{commit}","version":"{VERSION}"}}\n'.encode()
        self.assertEqual(actual.pop(manifest), ((0, 0, 0o644), expected))
        self.assertEqual(actual, baseline)


if __name__ == "__main__":
    unittest.main()
