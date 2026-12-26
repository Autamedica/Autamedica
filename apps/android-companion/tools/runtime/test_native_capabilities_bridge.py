#!/usr/bin/env python3
"""Unit tests for CompanionBridge 12 native Termux:API-equivalent capabilities (#1322)."""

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


class NativeCapabilitiesBridgeClientTest(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.token = "b" * 64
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

            def _send_bytes(self, status: int, ctype: str, data: bytes) -> None:
                self.send_response(status)
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            def do_GET(self) -> None:
                if not self._verify_auth():
                    return
                test_case.recorded_requests.append(("GET", self.path, None))
                if test_case.next_override is not None:
                    status, payload = test_case.next_override
                    test_case.next_override = None
                    self._send_json(status, payload)
                    return
                if self.path == "/v1/native/battery":
                    self._send_json(200, {"ok": True, "capability": "battery", "percentage": 84, "charging": True, "plugged": "usb"})
                    return
                if self.path == "/v1/native/wakelock":
                    self._send_json(200, {"ok": True, "capability": "wakelock", "held": True, "remainingMs": 59000})
                    return
                if self.path == "/v1/native/wifi":
                    self._send_json(200, {"ok": True, "capability": "wifi", "connected": True, "ipAddress": "192.168.1.50", "rssiDbm": -55})
                    return
                if self.path == "/v1/native/notifications":
                    self._send_json(200, {"ok": True, "capability": "notification", "count": 1, "notifications": [{"id": "n1"}]})
                    return
                if self.path.startswith("/v1/native/clipboard"):
                    self._send_json(200, {"ok": True, "capability": "clipboard", "text": "texto-prueba", "length": 12})
                    return
                if self.path == "/v1/native/camera/list":
                    self._send_json(200, {"ok": True, "capability": "camera", "count": 2, "cameras": [{"id": "0", "facing": "back"}]})
                    return
                if self.path == "/v1/native/camera/photo?id=cam_1234":
                    self._send_bytes(200, "image/jpeg", b"\xff\xd8\xff\xe0MOCKJPEG\xff\xd9")
                    return
                if self.path.startswith("/v1/native/jobs"):
                    self._send_json(200, {"ok": True, "capability": "job_scheduler", "count": 1, "jobs": [{"jobId": "job1"}]})
                    return
                if self.path == "/v1/native/approval/status":
                    self._send_json(200, {"ok": True, "capability": "approval", "biometricAvailable": True})
                    return
                if self.path == "/v1/native/permissions":
                    self._send_json(200, {"ok": True, "permissions": {"camera": {"granted": True}}})
                    return
                if self.path.startswith("/v1/native/audit"):
                    self._send_json(200, {"ok": True, "count": 1, "entries": [{"capability": "battery", "outcome": "ok"}]})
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
                if self.path == "/v1/native/wakelock/acquire":
                    self._send_json(200, {"ok": True, "capability": "wakelock", "held": True, "durationMs": 30000})
                    return
                if self.path == "/v1/native/wakelock/release":
                    self._send_json(200, {"ok": True, "capability": "wakelock", "held": False, "released": True})
                    return
                if self.path == "/v1/native/notifications/post":
                    self._send_json(200, {"ok": True, "capability": "notification", "id": "n1"})
                    return
                if self.path == "/v1/native/notifications/cancel":
                    self._send_json(200, {"ok": True, "capability": "notification", "id": "n1", "cancelled": True})
                    return
                if self.path == "/v1/native/clipboard":
                    self._send_json(200, {"ok": True, "capability": "clipboard", "written": True})
                    return
                if self.path == "/v1/native/dialog":
                    self._send_json(200, {"ok": True, "capability": "dialog", "type": "confirm", "action": "yes", "confirmed": True})
                    return
                if self.path == "/v1/native/camera/capture":
                    self._send_json(200, {"ok": True, "capability": "camera", "photoId": "cam_1234", "mimeType": "image/jpeg"})
                    return
                if self.path == "/v1/native/location":
                    self._send_json(200, {"ok": True, "capability": "location", "latitude": -34.6, "longitude": -58.4, "accuracyMeters": 12.0, "ageMs": 40})
                    return
                if self.path == "/v1/native/jobs/schedule":
                    self._send_json(200, {"ok": True, "capability": "job_scheduler", "scheduled": True, "job": {"jobId": "job1"}})
                    return
                if self.path == "/v1/native/jobs/cancel":
                    self._send_json(200, {"ok": True, "capability": "job_scheduler", "jobId": "job1", "cancelled": True})
                    return
                if self.path == "/v1/native/toast":
                    self._send_json(200, {"ok": True, "capability": "toast", "shown": True, "duration": "short"})
                    return
                if self.path == "/v1/native/vibrate":
                    self._send_json(200, {"ok": True, "capability": "vibrate", "vibrated": True, "mode": "oneshot"})
                    return
                if self.path == "/v1/native/approval":
                    self._send_json(200, {"ok": True, "capability": "approval", "approved": True, "decision": "approved"})
                    return
                if self.path == "/v1/native/permissions/request":
                    self._send_json(200, {"ok": True, "prompted": True, "grants": {"android.permission.CAMERA": True}})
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

    def test_all_12_native_capabilities_happy_path(self) -> None:
        self.assertEqual(self.bridge.native_battery()["percentage"], 84)
        self.assertTrue(self.bridge.native_wakelock_acquire(duration_ms=30000)["held"])
        self.assertTrue(self.bridge.native_wakelock_status()["held"])
        self.assertFalse(self.bridge.native_wakelock_release()["held"])
        self.assertEqual(self.bridge.native_wifi()["ipAddress"], "192.168.1.50")
        self.assertEqual(self.bridge.native_notification_post("Hola", notification_id="n1")["id"], "n1")
        self.assertEqual(self.bridge.native_notifications_list()["count"], 1)
        self.assertTrue(self.bridge.native_notification_cancel("n1")["cancelled"])
        self.assertTrue(self.bridge.native_clipboard_set("texto-prueba")["written"])
        self.assertEqual(self.bridge.native_clipboard_get()["text"], "texto-prueba")
        self.assertTrue(self.bridge.native_dialog("confirm", message="¿Seguir?")["confirmed"])
        self.assertEqual(self.bridge.native_camera_list()["count"], 2)
        cap = self.bridge.native_camera_capture(facing="back")
        self.assertEqual(cap["photoId"], "cam_1234")
        photo_out = Path(self.tmp.name) / "photo.jpg"
        self.bridge.native_camera_download("cam_1234", photo_out)
        self.assertTrue(photo_out.read_bytes().startswith(b"\xff\xd8\xff"))
        loc = self.bridge.native_location(accuracy="high")
        self.assertAlmostEqual(loc["latitude"], -34.6)
        self.assertTrue(self.bridge.native_job_schedule(job_id="job1", delay_ms=5000)["scheduled"])
        self.assertEqual(self.bridge.native_jobs_list()["count"], 1)
        self.assertTrue(self.bridge.native_job_cancel("job1")["cancelled"])
        self.assertTrue(self.bridge.native_toast("Listo", duration="short")["shown"])
        self.assertTrue(self.bridge.native_vibrate(duration_ms=250)["vibrated"])
        self.assertTrue(self.bridge.native_approval_status()["biometricAvailable"])
        self.assertTrue(self.bridge.native_approval_request()["approved"])
        self.assertTrue(self.bridge.native_permissions()["permissions"]["camera"]["granted"])
        self.assertTrue(self.bridge.native_permissions_request(capability="camera")["prompted"])
        self.assertEqual(self.bridge.native_audit(limit=10, capability="battery")["count"], 1)

    def test_structured_errors_are_distinguishable(self) -> None:
        self.next_override = (403, {"ok": False, "capability": "camera", "reason": "permission_denied", "permission": "android.permission.CAMERA"})
        with self.assertRaises(bridge_mod.CompanionBridgeError) as ctx_403:
            self.bridge.native_camera_capture()
        self.assertIn("HTTP 403", str(ctx_403.exception))
        self.assertIn("permission_denied", str(ctx_403.exception))

        self.next_override = (408, {"ok": False, "capability": "dialog", "reason": "timeout", "action": "timeout"})
        with self.assertRaises(bridge_mod.CompanionBridgeError) as ctx_408:
            self.bridge.native_dialog("confirm", timeout_ms=2000)
        self.assertIn("HTTP 408", str(ctx_408.exception))
        self.assertIn("timeout", str(ctx_408.exception))

        self.next_override = (409, {"ok": False, "capability": "approval", "reason": "user_cancelled", "decision": "cancelled"})
        with self.assertRaises(bridge_mod.CompanionBridgeError) as ctx_409:
            self.bridge.native_approval_request()
        self.assertIn("HTTP 409", str(ctx_409.exception))
        self.assertIn("user_cancelled", str(ctx_409.exception))

        self.next_override = (503, {"ok": False, "capability": "vibrate", "reason": "hardware_unavailable"})
        with self.assertRaises(bridge_mod.CompanionBridgeError) as ctx_503:
            self.bridge.native_vibrate()
        self.assertIn("HTTP 503", str(ctx_503.exception))
        self.assertIn("hardware_unavailable", str(ctx_503.exception))


if __name__ == "__main__":
    unittest.main()
