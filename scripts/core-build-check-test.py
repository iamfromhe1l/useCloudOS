"""Loopback HTTP fixture tests for core-build-check.py."""
import json
import subprocess
import sys
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


VERSION = "v0.4.0-rc.1"
COMMIT = "299a433e11d5"
PROBE = Path(__file__).with_name("core-build-check.py")


class ProbeTest(unittest.TestCase):
    def setUp(self):
        requests = self.requests = []
        replies = self.replies = {
            "/api/v1/health": (200, {"status": "ok"}),
            "/api/v1/version": (200, {"version": VERSION, "commit": COMMIT}),
        }

        class Fixture(BaseHTTPRequestHandler):
            def log_message(self, fmt, *args):
                pass

            def do_GET(self):
                requests.append(self.path)
                code, payload = replies[self.path]
                body = payload if isinstance(payload, bytes) else json.dumps(payload).encode()
                self.send_response(code)
                self.send_header("Content-Length", str(len(body)))
                if code == 302:
                    self.send_header("Location", "/unexpected")
                self.end_headers()
                self.wfile.write(body)

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Fixture)
        thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(thread.join, 3)
        self.addCleanup(self.server.shutdown)

    def invoke(self, version=VERSION, commit=COMMIT, port=None):
        return subprocess.run(
            [sys.executable, "-I", str(PROBE), version, commit,
             str(self.server.server_port if port is None else port)],
            capture_output=True, text=True, timeout=5, check=False,
        )

    def test_exact_identity(self):
        self.assertEqual(self.invoke().returncode, 0)
        self.assertEqual(self.requests, ["/api/v1/health", "/api/v1/version"])

    def test_still_serving_previous_version_or_build(self):
        self.assertNotEqual(self.invoke(version="v0.3.0").returncode, 0)
        self.assertNotEqual(self.invoke(commit="abcdef0").returncode, 0)

    def test_unhealthy_service(self):
        self.replies["/api/v1/health"] = (503, {"status": "starting"})
        self.assertNotEqual(self.invoke().returncode, 0)
        self.assertEqual(self.requests, ["/api/v1/health"])

    def test_successful_http_with_wrong_health_is_not_healthy(self):
        self.replies["/api/v1/health"] = (200, {"status": "starting"})
        self.assertNotEqual(self.invoke().returncode, 0)
        self.assertEqual(self.requests, ["/api/v1/health"])

    def test_malformed_version_json(self):
        self.replies["/api/v1/version"] = (200, b"{")
        result = self.invoke()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("invalid JSON", result.stderr)

    def test_retry_or_redirect_is_not_implied(self):
        self.replies["/api/v1/version"] = (302, {})
        self.assertNotEqual(self.invoke().returncode, 0)
        self.assertEqual(self.requests, ["/api/v1/health", "/api/v1/version"])

    def test_oversized_body_not_dumped(self):
        marker = "fixture-internal-message"
        self.replies["/api/v1/version"] = (200, {"untrusted": marker + "x" * 5000})
        result = self.invoke()
        self.assertNotEqual(result.returncode, 0)
        self.assertNotIn(marker, result.stdout + result.stderr)

    def test_invalid_args_do_not_connect(self):
        self.assertNotEqual(self.invoke(commit="not a hash").returncode, 0)
        self.assertNotEqual(self.invoke(port=65536).returncode, 0)
        self.assertEqual(self.requests, [])


if __name__ == "__main__":
    unittest.main()
