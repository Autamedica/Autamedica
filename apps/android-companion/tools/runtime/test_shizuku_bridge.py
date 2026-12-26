#!/usr/bin/env python3
"""Unit tests for CompanionBridge Shizuku status, reconnect, permission, and exec client methods."""

from __future__ import annotations

import http.server
import json
import os
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bridge as bridge_mod


class ShizukuBridgeClientTest(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.token = "a" * 64
        self.token_path = Path(self.tmp.name) / "bridge.token"
        self.token_path.write_text(self.token, encoding="utf-8")
        self._saved_env_token = os.environ.pop("AUTAMEDICA_ANDROID_TOKEN", None)

        test_case = self
        self.recorded_requests: list[tuple[str, str, dict[str, Any] | None]] = []
        self.next_override: tuple[int, dict[str, Any]] | None = None

        class Handler(http.server.BaseHTTPRequestHandler):
            def log_message(self, format: str, *args: Any) -> None:
                return

            def _verify_auth(self) -> bool:
                if self.headers.get("Authorization") != f"Bearer {test_case.token}":
                    self._send_json(401, {"ok": False, "error": "unauthorized"})
                    return False
                return True

            def _send_json(self, status: int, payload: dict[str, Any]) -> None:
                raw = json.dumps(payload).encode("utf-8")
                self.send_response(status)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)

            def do_GET(self) -> None:
                if not self._verify_auth():
                    return
                test_case.recorded_requests.append(("GET", self.path, None))
                if self.path == "/v1/shizuku/status":
                    self._send_json(200, {
                        "ok": True,
                        "installed": True,
                        "state": "READY",
                        "ready": True,
                        "uid": 2000,
                        "execLoopbackOnly": True,
                    })
                    return
                self._send_json(404, {"ok": False, "error": "not_found"})

            def do_POST(self) -> None:
                if not self._verify_auth():
                    return
                length = int(self.headers.get("Content-Length", "0") or "0")
                raw_body = self.rfile.read(length) if length > 0 else b"{}"
                payload = json.loads(raw_body.decode("utf-8"))
                test_case.recorded_requests.append(("POST", self.path, payload))

                if test_case.next_override is not None:
                    status, override_payload = test_case.next_override
                    test_case.next_override = None
                    self._send_json(status, override_payload)
                    return

                if self.path == "/v1/shizuku/reconnect":
                    self._send_json(200, {"ok": True, "state": "READY", "ready": True, "uid": 2000})
                    return
                if self.path == "/v1/shizuku/request_permission":
                    self._send_json(200, {"ok": True, "requested": True, "reason": "permission_prompt_requested"})
                    return
                if self.path == "/v1/shizuku/exec":
                    self._send_json(200, {
                        "ok": True,
                        "exitCode": 0,
                        "timedOut": False,
                        "truncated": False,
                        "stdout": "uid=2000(shell)\n",
                        "stderr": "",
                        "uid": 2000,
                        "loopbackOnly": True,
                    })
                    return
                self._send_json(404, {"ok": False, "error": "not_found"})

        self.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        port = self.server.server_address[1]
        self.bridge = bridge_mod.CompanionBridge(
            base_url=f"http://127.0.0.1:{port}",
            token_path=self.token_path,
            timeout=5.0,
        )

    def tearDown(self) -> None:
        with self.bridge._conn_lock:
            for base in list(self.bridge._conns.keys()):
                self.bridge._close_conn(base)
        self.server.shutdown()
        self.server.server_close()
        if self._saved_env_token is not None:
            os.environ["AUTAMEDICA_ANDROID_TOKEN"] = self._saved_env_token
        self.tmp.cleanup()

    def test_shizuku_endpoints_happy_path(self) -> None:
        status = self.bridge.shizuku_status()
        self.assertTrue(status["ready"])
        self.assertEqual(status["uid"], 2000)

        reconn = self.bridge.shizuku_reconnect(timeout_ms=3000)
        self.assertTrue(reconn["ready"])

        perm = self.bridge.shizuku_request_permission()
        self.assertTrue(perm["requested"])

        res = self.bridge.shizuku_exec("id", timeout_ms=4000, max_output_bytes=8192)
        self.assertTrue(res["ok"])
        self.assertEqual(res["exitCode"], 0)
        self.assertIn("uid=2000", res["stdout"])

        self.assertEqual(self.recorded_requests[0], ("GET", "/v1/shizuku/status", None))
        self.assertEqual(self.recorded_requests[1], ("POST", "/v1/shizuku/reconnect", {"timeout_ms": 3000}))
        self.assertEqual(self.recorded_requests[2], ("POST", "/v1/shizuku/request_permission", {}))
        self.assertEqual(
            self.recorded_requests[3],
            ("POST", "/v1/shizuku/exec", {"command": "id", "timeout_ms": 4000, "max_output_bytes": 8192}),
        )

    def test_shizuku_error_responses_propagate_details(self) -> None:
        self.next_override = (403, {"ok": False, "reason": "loopback_only", "error": "loopback only"})
        with self.assertRaises(bridge_mod.CompanionBridgeError) as ctx_403:
            self.bridge.shizuku_exec("id")
        self.assertIn("HTTP 403", str(ctx_403.exception))
        self.assertIn("loopback_only", str(ctx_403.exception))

        self.next_override = (503, {"ok": False, "reason": "shizuku_unavailable", "state": "STOPPED"})
        with self.assertRaises(bridge_mod.CompanionBridgeError) as ctx_503:
            self.bridge.shizuku_exec("id")
        self.assertIn("HTTP 503", str(ctx_503.exception))
        self.assertIn("shizuku_unavailable", str(ctx_503.exception))


if __name__ == "__main__":
    unittest.main()
