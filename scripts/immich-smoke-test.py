"""Offline command and lifecycle tests. No sockets, Docker calls or listeners."""
import importlib.util
import json
import re
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("smoke", Path(__file__).with_name("immich-smoke.py"))
s = importlib.util.module_from_spec(spec)
spec.loader.exec_module(s)


class Fixture:
    def __init__(self):
        self.images = s.pins()
        self.info = dict(ID="local", OSType="linux", Architecture="x86_64", ServerVersion="29.1",
                         NCPU=4, MemTotal=8 << 30, DockerRootDir="/var/lib/docker",
                         Containers=0, **{"Swarm.LocalNodeState": "inactive"})
        self.events = []
        self.resources = {}
        self.networks = {}
        self.removed = []
        self.fault = None

    def __call__(self, *a, data=None):
        self.events.append(a)
        if a[0] == "version":
            return "29.1"
        if a[0] == "info":
            return json.dumps([self.info[key] for key in re.findall(r"json \.([\w.]+)", a[-1])])
        kind, action = a[:2]
        if action == "ls":
            return "none\nhost\nbridge" if kind == "network" else ""
        if action == "create":
            ident = f"{len(self.resources)+1:064x}"
            label = a[a.index("--label") + 1].split("=")[1]
            values = {"Internal": "--internal" in a, "Labels": {s.LABEL: label},
                      "EnableIPv6": False, "Options": {"com.docker.network.bridge.gateway_mode_ipv4":
                                                       "nat" if self.fault == "gateway" else "isolated"}}
            if kind == "network":
                self.networks[a[-1]] = ident
            if kind == "container":
                name = next(k for k, v in self.images.items() if v[0] == a[-1])
                target = s.TARGETS[name]
                mount = dict(Type="volume", Driver="local", RW=True, Name=ident, Destination=target)
                if self.fault == "shared":
                    mount["Name"] = "a" * 64
                if self.fault == "family":
                    mount.update(Type="bind", Source="/data/family")
                nets = {v.split(",")[0].split("=")[2]: {} for v in a if v.startswith("--network=")}
                for net in nets:
                    nets[net]["NetworkID"] = "foreign" if self.fault == "peer" else self.networks[net]
                values.update({"Config.Labels": values["Labels"], "Mounts": [mount] if target else [],
                               "HostConfig.PortBindings": {"2283/tcp": [{}]} if self.fault == "port" else {},
                               "HostConfig.PublishAllPorts": False, "NetworkSettings.Networks": nets,
                               "State.Running": True, "State.Health.Status": "unhealthy" if self.fault == "health" else "healthy",
                               "service": name, "env": data})
            self.resources[ident] = values
            return ident
        if action == "inspect":
            if kind == "image":
                return json.dumps(next(v[1] for v in self.images.values() if v[0] == a[-1]))
            field = a[3][8:-2]
            return json.dumps(self.resources[a[-1]][field])
        if action == "rm":
            self.removed.append(a[-1])
            return ""
        if action == "start":
            return a[-1]
        if action == "exec":
            return '{"res":"pong"}:' + ("302" if self.fault == "redirect" else "200")
        raise AssertionError(a)


class TestSmoke(unittest.TestCase):
    def setUp(self):
        guard = patch.object(s.subprocess, "run", side_effect=AssertionError("real command"))
        guard.start()
        self.addCleanup(guard.stop)
        self.fake = Fixture()

    def test_default_only_reads(self):
        with patch.object(sys, "argv", ["probe", "--guest", "test", "--scratch", "/tmp/test"]), \
                patch.object(s, "local_gate", return_value="local"), patch.object(s, "client", return_value=self.fake), \
                patch.object(s.shutil, "disk_usage", return_value=SimpleNamespace(free=20 << 30)), \
                patch.object(s, "smoke", side_effect=AssertionError("unexpected execution")):
            # The explicit fixture provides storage without touching a Docker directory.
            s.main()
        self.assertTrue(all(a[0] in ("info", "version") or a[1] in ("ls", "inspect") for a in self.fake.events))

    def test_client_never_inherits_host_context(self):
        work = Path("/tmp/immich-smoke-fixture")
        with patch.object(s.subprocess, "run", return_value=SimpleNamespace(returncode=1, stderr="hidden")) as run:
            with self.assertRaisesRegex(s.Blocked, "^Docker check failed: container$"):
                s.client(work)("container", "create", data="password")
        args, options = run.call_args
        self.assertEqual(args[0][:5], ["/usr/bin/docker", "--config", str(work), "--host", "unix:///run/docker.sock"])
        self.assertNotIn("password", repr(args))
        self.assertEqual(options["env"], {"PATH": "/usr/bin:/bin", "HOME": str(work)})

    def test_no_execution_if_gate_fails(self):
        with patch.object(sys, "argv", ["probe", "--guest", "production", "--scratch", "/data/family",
                                      "--run-disposable"]), patch.object(s, "client") as client:
            with self.assertRaises(s.Blocked):
                s.main()
            client.assert_not_called()

    def test_refuse_non_guest(self):
        with self.assertRaises(s.Blocked):
            s.local_gate("production", Path("/data/family"))

    def test_preflight_fail_closed(self):
        for key, value in (("Containers", 1), ("ID", "remote"), ("MemTotal", 42),
                           ("ServerVersion", "27"), ("Architecture", "arm64"), ("NCPU", 1)):
            f = Fixture()
            f.info[key] = value
            with self.subTest(key=key), self.assertRaises(s.Blocked):
                s.preflight(f, f.images, "local", lambda _: SimpleNamespace(free=20 << 30))
        with self.assertRaises(s.Blocked):
            s.preflight(self.fake, self.fake.images, "local", lambda _: SimpleNamespace(free=0))
        with self.assertRaises(s.Blocked):
            s.preflight(self.fake, {"wrong": (self.fake.images[s.SERVER][0], "wrong")}, "local",
                        lambda _: SimpleNamespace(free=20 << 30))

    def test_scope(self):
        f = self.fake
        with patch.object(s.secrets, "token_hex", side_effect=["fixture", "temporary-password"]):
            s.smoke(f, f.images)
        self.assertEqual(f.removed, list(reversed(f.resources)))
        self.assertEqual(len(f.removed), 7)
        self.assertNotIn("temporary-password", repr(f.events))
        for a in f.events:
            if a[:2] == ("container", "create"):
                self.assertIn("--pull=never", a)
                self.assertFalse(any(v.startswith(("-p", "--publish", "--privileged", "--volume")) for v in a))
        members = [v for v in f.resources.values() if "service" in v]
        self.assertEqual([v["service"] for v in members], list(s.TARGETS))
        for v in members:
            self.assertEqual("temporary-password" in v["env"], v["service"] in ("database", s.SERVER))
        edges = [next(iter(v["NetworkSettings.Networks"])) for v in members[:-1]]
        self.assertEqual(len(set(edges)), 3)
        self.assertEqual(set(edges), set(members[-1]["NetworkSettings.Networks"]))

    def test_scoped_rollback(self):
        for fault in ("gateway", "peer", "port", "family", "shared", "health", "redirect"):
            f = Fixture()
            f.fault = fault
            with self.subTest(fault=fault), self.assertRaises(s.Blocked):
                s.smoke(f, f.images)
            self.assertEqual(f.removed, list(reversed(f.resources)))
            if fault in ("family", "port"):
                self.assertFalse(any(a[1] == "start" for a in f.events))

    def test_never_remove_foreign(self):
        f = self.fake
        foreign = f("network", "create", "--label", s.LABEL + "=other")
        with self.assertRaises(s.Blocked):
            s.cleanup(f, [("network", foreign)], "ours")
        self.assertFalse(f.removed)


if __name__ == "__main__":
    unittest.main()
