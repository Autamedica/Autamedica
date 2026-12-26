"""Autamedica Companion Bridge HTTP client (v0.9.0 — Autonomous & Full Accessibility)."""

from __future__ import annotations

import http.client
import json
import os
import socket
import struct
import subprocess
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Iterator


DEFAULT_BRIDGE_URL = os.environ.get("AUTAMEDICA_ANDROID_URL", "http://127.0.0.1:18765")
FALLBACK_BRIDGE_URLS = ("http://127.0.0.1:18765", "http://127.0.0.1:18775")
DEFAULT_TOKEN_PATH = Path(
    os.environ.get("AUTAMEDICA_ANDROID_TOKEN_PATH", "/root/.local/share/autamedica-android/bridge.token")
)
AUTAMEDICA_PACKAGE = "com.autamedica.android"
TERMUX_PACKAGE = "com.termux"


@dataclass
class ScreenSize:
    width: int
    height: int


class CompanionBridgeError(RuntimeError):
    """Raised when the Companion bridge fails or returns an error."""


class CompanionBridge:
    """Thin, zero-dependency HTTP client for Autamedica Companion Bridge v0.9.0."""

    def __init__(
        self,
        base_url: str = DEFAULT_BRIDGE_URL,
        token_path: Path = DEFAULT_TOKEN_PATH,
        timeout: float = 15.0,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.token_path = Path(token_path)
        self.timeout = timeout
        self.token = self._load_token()
        self._screen_size: ScreenSize | None = None
        self._conn_lock = threading.Lock()
        self._conns: dict[str, http.client.HTTPConnection] = {}

    def _load_token(self) -> str:
        env_tok = os.environ.get("AUTAMEDICA_ANDROID_TOKEN", "").strip()
        if env_tok:
            return env_tok
        if not self.token_path.exists():
            raise CompanionBridgeError(f"Bridge token not found at {self.token_path}")
        token = self.token_path.read_text(encoding="utf-8").strip()
        if not token:
            raise CompanionBridgeError(f"Bridge token is empty at {self.token_path}")
        return token

    def _headers(self, content_type: str | None = None) -> dict[str, str]:
        headers = {
            "Authorization": f"Bearer {self.token}",
            "Connection": "keep-alive",
        }
        if content_type:
            headers["Content-Type"] = content_type
        return headers

    def _candidate_urls(self) -> list[str]:
        candidates = [self.base_url]
        for fallback in FALLBACK_BRIDGE_URLS:
            if fallback not in candidates:
                candidates.append(fallback)
        return candidates

    def _get_conn(self, base: str) -> http.client.HTTPConnection:
        conn = self._conns.get(base)
        if conn is not None:
            return conn
        parsed = urllib.parse.urlparse(base)
        host = parsed.hostname or "127.0.0.1"
        port = parsed.port or (443 if parsed.scheme == "https" else 80)
        conn = http.client.HTTPConnection(host, port, timeout=self.timeout)
        self._conns[base] = conn
        return conn

    def _close_conn(self, base: str) -> None:
        conn = self._conns.pop(base, None)
        if conn is not None:
            try:
                conn.close()
            except Exception:
                pass

    def _request_raw(
        self,
        method: str,
        path: str,
        body: bytes | None = None,
        content_type: str | None = None,
        timeout: float | None = None,
    ) -> tuple[int, dict[str, str], bytes]:
        headers = self._headers(content_type)
        effective_timeout = max(0.5, float(timeout)) if timeout is not None else self.timeout
        last_conn_err: Exception | None = None
        for base in self._candidate_urls():
            for attempt in range(2):
                with self._conn_lock:
                    conn = self._get_conn(base)
                    try:
                        conn.timeout = effective_timeout
                        if conn.sock is not None:
                            try:
                                conn.sock.settimeout(effective_timeout)
                            except OSError:
                                pass
                        conn.request(method, path, body=body, headers=headers)
                        if conn.sock is not None:
                            try:
                                conn.sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
                                conn.sock.settimeout(effective_timeout)
                            except OSError:
                                pass
                        resp = conn.getresponse()
                        data = resp.read()
                        resp_headers = {k.lower(): v for k, v in resp.getheaders()}
                        if resp_headers.get("connection", "").lower() == "close":
                            self._close_conn(base)
                        else:
                            conn.timeout = self.timeout
                            if conn.sock is not None:
                                try:
                                    conn.sock.settimeout(self.timeout)
                                except OSError:
                                    pass
                        self.base_url = base
                        return resp.status, resp_headers, data
                    except (http.client.HTTPException, BrokenPipeError, ConnectionResetError) as exc:
                        self._close_conn(base)
                        last_conn_err = exc
                        if attempt == 0:
                            continue
                    except OSError as exc:
                        self._close_conn(base)
                        last_conn_err = exc
                        break
        raise CompanionBridgeError(
            f"{method} {path} connection error: {last_conn_err}"
        ) from last_conn_err

    def get(self, path: str) -> dict[str, Any]:
        status, _, raw_bytes = self._request_raw("GET", path)
        raw = raw_bytes.decode("utf-8", errors="replace")
        if status >= 400:
            raise CompanionBridgeError(f"GET {path} failed with HTTP {status}: {raw}")
        return json.loads(raw) if raw else {"ok": True}

    def post(
        self,
        path: str,
        payload: dict[str, Any] | None = None,
        timeout: float | None = None,
    ) -> dict[str, Any]:
        body = json.dumps(payload or {}).encode("utf-8")
        status, _, raw_bytes = self._request_raw(
            "POST", path, body=body, content_type="application/json", timeout=timeout
        )
        raw = raw_bytes.decode("utf-8", errors="replace")
        if status >= 400:
            raise CompanionBridgeError(f"POST {path} failed with HTTP {status}: {raw}")
        return json.loads(raw) if raw else {"ok": True}

    def _get_optional(self, path: str) -> dict[str, Any]:
        try:
            return self.get(path)
        except CompanionBridgeError as exc:
            if "HTTP 404" in str(exc):
                return {"ok": False, "unsupported": True, "path": path}
            raise

    def _post_optional(self, path: str, payload: dict[str, Any] | None = None) -> dict[str, Any]:
        try:
            return self.post(path, payload)
        except CompanionBridgeError as exc:
            if "HTTP 404" in str(exc):
                return {"ok": False, "unsupported": True, "path": path}
            raise

    # --- Health, Device, Displays, Windows, Packages ---

    def health(self) -> dict[str, Any]:
        return self.get("/v1/health")

    def device_info(self) -> dict[str, Any]:
        return self.get("/v1/device")

    def list_packages(self) -> list[str]:
        return list(self.get("/v1/packages").get("packages", []))

    def displays(self) -> list[dict[str, Any]]:
        return list(self.get("/v1/displays").get("displays", []))

    def windows(self, display_id: int = 0) -> dict[str, Any]:
        qs = f"?display_id={int(display_id)}" if display_id > 0 else ""
        return self._get_optional(f"/v1/windows{qs}")

    def recover_accessibility_settings(self) -> dict[str, Any]:
        return self._post_optional("/v1/recovery/accessibility_settings", {})

    # --- Screenshots ---

    def screenshot(
        self,
        out_path: Path,
        display_id: int = 0,
        window_id: int = -1,
        scale: float = 1.0,
        fmt: str = "png",
        quality: int = 75,
        fresh: bool = False,
    ) -> tuple[Path, ScreenSize]:
        params: list[str] = []
        if display_id > 0:
            params.append(f"display_id={int(display_id)}")
        if window_id > 0:
            params.append(f"window_id={int(window_id)}")
        fmt_l = (fmt or "png").lower()
        if fmt_l == "png" and scale >= 0.999:
            # APK >= 0.9.2 (#1112) returns a compressed 540px JPEG by default; ask for the
            # legacy full-resolution PNG explicitly so coordinates and _screen_size stay exact.
            params.append("full=1")
        else:
            if scale < 0.999:
                params.append(f"scale={scale:.2f}")
            params.append(f"format={fmt_l}")
            if fmt_l != "png":
                params.append(f"quality={int(quality)}")
            # Honour the caller's scale exactly instead of the server's default 540px cap.
            params.append("max_width=0")
        if fresh:
            params.append("fresh=1")
        qs = ("?" + "&".join(params)) if params else ""
        status, headers, data = self._request_raw("GET", f"/v1/screenshot{qs}")
        if status >= 400:
            err_body = data.decode("utf-8", errors="replace")
            raise CompanionBridgeError(f"GET /v1/screenshot{qs} failed with HTTP {status}: {err_body}")

        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_bytes(data)
        hdr_w = headers.get("x-screenshot-width")
        hdr_h = headers.get("x-screenshot-height")
        if hdr_w and hdr_h and hdr_w.isdigit() and hdr_h.isdigit():
            size = ScreenSize(width=int(hdr_w), height=int(hdr_h))
        elif data[:8] == b"\x89PNG\r\n\x1a\n":
            size = parse_png_dimensions(data)
        else:
            size = self._screen_size or ScreenSize(width=1080, height=2400)
        if display_id <= 0 and window_id <= 0 and scale >= 0.999:
            self._screen_size = size
        return out_path, size

    # --- Accessibility Perception ---

    def ui_tree(self, display_id: int = 0, window_id: int = -1) -> dict[str, Any]:
        params: list[str] = []
        if display_id > 0:
            params.append(f"display_id={int(display_id)}")
        if window_id > 0:
            params.append(f"window_id={int(window_id)}")
        qs = ("?" + "&".join(params)) if params else ""
        tree = self.get(f"/v1/ui{qs}")
        root = tree.get("root")
        if display_id <= 0 and window_id <= 0 and isinstance(root, dict):
            bounds = root.get("bounds")
            if isinstance(bounds, list) and len(bounds) == 4:
                w, h = int(bounds[2]), int(bounds[3])
                if w > 0 and h > 0:
                    self._screen_size = ScreenSize(width=w, height=h)
        return tree

    def ui_compact(
        self,
        display_id: int = 0,
        viewport_only: bool = False,
        visible_only: bool = False,
        all_windows: bool = False,
        window_id: int = -1,
    ) -> dict[str, Any]:
        params: list[str] = []
        if display_id > 0:
            params.append(f"display_id={int(display_id)}")
        if window_id > 0:
            params.append(f"window_id={int(window_id)}")
        if viewport_only:
            params.append("viewport_only=1")
        if visible_only:
            params.append("visible_only=1")
        if all_windows:
            params.append("all_windows=1")
        qs = ("?" + "&".join(params)) if params else ""
        try:
            data = self.get(f"/v1/ui/compact{qs}")
            bounds = data.get("bounds")
            if display_id <= 0 and window_id <= 0 and isinstance(bounds, list) and len(bounds) == 4:
                w, h = int(bounds[2]), int(bounds[3])
                if w > 0 and h > 0:
                    self._screen_size = ScreenSize(width=w, height=h)
            return data
        except CompanionBridgeError as exc:
            if "HTTP 404" not in str(exc):
                raise
        tree = self.ui_tree(display_id=display_id)
        elements: list[dict[str, Any]] = []
        for n in self.iter_nodes(tree):
            txt = str(n.get("text") or "").strip()
            desc = str(n.get("description") or "").strip()
            hint = str(n.get("hint") or "").strip()
            if txt or desc or hint or n.get("clickable") or n.get("editable") or n.get("checkable"):
                el = dict(n)
                el.pop("children", None)
                el["ref"] = f"e{len(elements) + 1}"
                elements.append(el)
        return {
            "available": bool(tree.get("available")),
            "package": str(tree.get("package", "")),
            "elementCount": len(elements),
            "elements": elements,
            "fallback": True,
        }

    def ui_gate_check(self, display_id: int = 0) -> dict[str, Any]:
        qs = f"?display_id={int(display_id)}" if display_id > 0 else ""
        return self._get_optional(f"/v1/ui/gate_check{qs}")

    def foreground_package(self) -> str:
        return str(self.ui_tree().get("package", ""))

    def iter_nodes(self, tree: dict[str, Any] | None = None) -> Iterator[dict[str, Any]]:
        data = tree if tree is not None else self.ui_tree()
        root = data.get("root") if isinstance(data, dict) else None
        if not isinstance(root, dict):
            return
        stack: list[dict[str, Any]] = [root]
        while stack:
            node = stack.pop()
            yield node
            children = node.get("children")
            if isinstance(children, list):
                for child in reversed(children):
                    if isinstance(child, dict):
                        stack.append(child)

    def find_nodes(
        self,
        text: str = "",
        view_id: str = "",
        editable: bool | None = None,
        clickable: bool | None = None,
        tree: dict[str, Any] | None = None,
    ) -> list[dict[str, Any]]:
        needle = text.lower().strip()
        vid = view_id.lower().strip()
        matches: list[dict[str, Any]] = []
        for node in self.iter_nodes(tree):
            if editable is not None and bool(node.get("editable")) != editable:
                continue
            if clickable is not None and bool(node.get("clickable")) != clickable:
                continue
            if vid and vid not in str(node.get("viewId", "")).lower():
                continue
            if needle:
                hay = f"{node.get('text', '')} {node.get('description', '')}".lower()
                if needle not in hay:
                    continue
            matches.append(node)
        return matches

    # --- Accessibility Actions & Waits ---

    def _target_payload(
        self,
        path: str = "",
        ref: str = "",
        snapshot_id: str = "",
        display_id: int = 0,
        window_id: int = -1,
        expected_package: str = "",
        strict_generation: bool = False,
        auto_heal: bool = False,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {}
        if path:
            payload["path"] = path
        if ref:
            payload["ref"] = ref
        if snapshot_id:
            payload["snapshot_id"] = snapshot_id
        if display_id > 0:
            payload["display_id"] = int(display_id)
        if window_id > 0:
            payload["window_id"] = int(window_id)
        if expected_package:
            payload["expected_package"] = expected_package
        if strict_generation:
            payload["strict_generation"] = True
        if auto_heal:
            payload["auto_heal"] = True
        return payload

    def set_text(
        self,
        path: str = "",
        text: str = "",
        ref: str = "",
        snapshot_id: str = "",
        expected_package: str = "",
        strict_generation: bool = False,
        display_id: int = 0,
        window_id: int = -1,
        auto_heal: bool = False,
    ) -> dict[str, Any]:
        payload = self._target_payload(
            path, ref, snapshot_id, display_id, window_id, expected_package, strict_generation, auto_heal
        )
        payload["text"] = text
        try:
            return self.post("/v1/set_text", payload)
        except CompanionBridgeError as exc:
            if "HTTP 404" not in str(exc) or not path:
                raise
        self.click(path)
        time.sleep(0.25)
        return self.type_text(text)

    def click(
        self,
        path: str = "",
        ref: str = "",
        snapshot_id: str = "",
        expected_package: str = "",
        strict_generation: bool = False,
        display_id: int = 0,
        window_id: int = -1,
        auto_heal: bool = False,
    ) -> dict[str, Any]:
        payload = self._target_payload(
            path, ref, snapshot_id, display_id, window_id, expected_package, strict_generation, auto_heal
        )
        return self.post("/v1/click", payload)

    def node_action(
        self,
        node_action: str,
        path: str = "",
        ref: str = "",
        snapshot_id: str = "",
        display_id: int = 0,
        window_id: int = -1,
        expected_package: str = "",
        strict_generation: bool = False,
        auto_heal: bool = False,
        **extra: Any,
    ) -> dict[str, Any]:
        payload = self._target_payload(
            path, ref, snapshot_id, display_id, window_id, expected_package, strict_generation, auto_heal
        )
        payload["node_action"] = node_action
        payload.update(extra)
        return self._post_optional("/v1/node_action", payload)

    def click_node(self, node: dict[str, Any]) -> dict[str, Any]:
        path = node.get("path")
        if path:
            try:
                return self.click(str(path))
            except CompanionBridgeError:
                pass
        bounds = node.get("bounds")
        if isinstance(bounds, list) and len(bounds) == 4:
            cx = (int(bounds[0]) + int(bounds[2])) // 2
            cy = (int(bounds[1]) + int(bounds[3])) // 2
            return self.tap(cx, cy)
        raise CompanionBridgeError(f"Node has neither clickable path nor bounds: {node}")

    def click_text(
        self,
        text: str = "",
        view_id: str = "",
        timeout_ms: int = 3000,
        expected_package: str = "",
        display_id: int = 0,
        window_id: int = -1,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {"text": text, "view_id": view_id, "timeout_ms": int(timeout_ms)}
        if expected_package:
            payload["expected_package"] = expected_package
        if display_id > 0:
            payload["display_id"] = int(display_id)
        if window_id > 0:
            payload["window_id"] = int(window_id)
        try:
            return self.post("/v1/click_text", payload)
        except CompanionBridgeError as exc:
            if "HTTP 404" not in str(exc):
                raise
        deadline = time.monotonic() + max(0.1, timeout_ms / 1000.0)
        while True:
            matches = self.find_nodes(text=text, view_id=view_id)
            if matches:
                target = next((m for m in matches if m.get("clickable")), matches[0])
                return self.click_node(target)
            if time.monotonic() >= deadline:
                raise CompanionBridgeError(f"click_text fallback did not find text={text!r} view_id={view_id!r}")
            time.sleep(0.25)

    def click_any_text(
        self,
        texts: list[str],
        view_id: str = "",
        timeout_ms: int = 3000,
        expected_package: str = "",
        display_id: int = 0,
        window_id: int = -1,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {"texts": list(texts), "timeout_ms": int(timeout_ms)}
        if view_id:
            payload["view_id"] = view_id
        if expected_package:
            payload["expected_package"] = expected_package
        if display_id > 0:
            payload["display_id"] = int(display_id)
        if window_id > 0:
            payload["window_id"] = int(window_id)
        res = self._post_optional("/v1/click_any_text", payload)
        if not res.get("unsupported"):
            return res
        for candidate in texts:
            try:
                return self.click_text(candidate, view_id=view_id, timeout_ms=max(400, timeout_ms // max(1, len(texts))))
            except CompanionBridgeError:
                continue
        raise CompanionBridgeError(f"click_any_text failed for {texts}")

    def wait_for_text(
        self,
        text: str = "",
        timeout_s: float = 8.0,
        poll_s: float = 0.35,
        view_id: str = "",
        expected_package: str = "",
        display_id: int = 0,
        window_id: int = -1,
    ) -> dict[str, Any] | None:
        payload: dict[str, Any] = {"timeout_ms": int(max(200, timeout_s * 1000))}
        if text:
            payload["text"] = text
        if view_id:
            payload["view_id"] = view_id
        if expected_package:
            payload["expected_package"] = expected_package
        if display_id > 0:
            payload["display_id"] = int(display_id)
        if window_id > 0:
            payload["window_id"] = int(window_id)
        try:
            res = self.post("/v1/wait_for_text", payload)
            return res.get("element") or res
        except CompanionBridgeError as exc:
            msg = str(exc)
            if "HTTP 409" in msg and "timeout" in msg.lower():
                return None
            if "HTTP 404" not in msg:
                raise
        deadline = time.monotonic() + timeout_s
        while time.monotonic() < deadline:
            nodes = self.find_nodes(text=text, view_id=view_id)
            if nodes:
                return nodes[0]
            time.sleep(poll_s)
        return None

    def wait_gone(
        self,
        text: str = "",
        view_id: str = "",
        expected_package: str = "",
        display_id: int = 0,
        window_id: int = -1,
        timeout_ms: int = 5000,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {"timeout_ms": int(timeout_ms)}
        if text:
            payload["text"] = text
        if view_id:
            payload["view_id"] = view_id
        if expected_package:
            payload["expected_package"] = expected_package
        if display_id > 0:
            payload["display_id"] = int(display_id)
        if window_id > 0:
            payload["window_id"] = int(window_id)
        return self._post_optional("/v1/wait_gone", payload)

    def wait_idle(self, quiet_ms: int = 300, timeout_ms: int = 5000) -> dict[str, Any]:
        return self._post_optional("/v1/wait_idle", {"quiet_ms": int(quiet_ms), "timeout_ms": int(timeout_ms)})

    def assert_text(
        self,
        text: str = "",
        view_id: str = "",
        expected_package: str = "",
        display_id: int = 0,
        window_id: int = -1,
        exists: bool = True,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {"exists": bool(exists)}
        if text:
            payload["text"] = text
        if view_id:
            payload["view_id"] = view_id
        if expected_package:
            payload["expected_package"] = expected_package
        if display_id > 0:
            payload["display_id"] = int(display_id)
        if window_id > 0:
            payload["window_id"] = int(window_id)
        return self._post_optional("/v1/assert_text", payload)

    def keyboard_hide(self, mode: str = "pulse_hide") -> dict[str, Any]:
        return self._post_optional("/v1/keyboard/hide", {"mode": mode})

    def scroll(
        self,
        direction: str = "forward",
        path: str = "",
        ref: str = "",
        snapshot_id: str = "",
        expected_package: str = "",
        display_id: int = 0,
        window_id: int = -1,
        auto_heal: bool = False,
    ) -> dict[str, Any]:
        payload = self._target_payload(
            path, ref, snapshot_id, display_id, window_id, expected_package, False, auto_heal
        )
        payload["direction"] = direction
        try:
            return self.post("/v1/scroll", payload)
        except CompanionBridgeError as exc:
            if "HTTP 404" not in str(exc):
                raise
        return self.scroll_up() if direction.lower() in ("backward", "up") else self.scroll_down()

    def scroll_until(
        self,
        text: str = "",
        view_id: str = "",
        direction: str = "forward",
        max_scrolls: int = 8,
        delay_ms: int = 220,
        click: bool = False,
        path: str = "",
        ref: str = "",
        snapshot_id: str = "",
        expected_package: str = "",
        display_id: int = 0,
        window_id: int = -1,
    ) -> dict[str, Any]:
        payload = self._target_payload(path, ref, snapshot_id, display_id, window_id, expected_package)
        payload.update({
            "direction": direction,
            "max_scrolls": int(max_scrolls),
            "delay_ms": int(delay_ms),
            "click": bool(click),
        })
        if text:
            payload["text"] = text
        if view_id:
            payload["view_id"] = view_id
        return self.post("/v1/scroll_until", payload)

    def ime_action(
        self,
        path: str = "",
        ref: str = "",
        snapshot_id: str = "",
        expected_package: str = "",
        display_id: int = 0,
        window_id: int = -1,
    ) -> dict[str, Any]:
        payload = self._target_payload(path, ref, snapshot_id, display_id, window_id, expected_package)
        return self.post("/v1/ime_action", payload)

    def long_press(
        self,
        path: str = "",
        ref: str = "",
        snapshot_id: str = "",
        x: int | None = None,
        y: int | None = None,
        duration_ms: int = 650,
        expected_package: str = "",
        display_id: int = 0,
        window_id: int = -1,
    ) -> dict[str, Any]:
        payload = self._target_payload(path, ref, snapshot_id, display_id, window_id, expected_package)
        payload["duration_ms"] = int(duration_ms)
        if x is not None and y is not None:
            payload["x"] = int(x)
            payload["y"] = int(y)
        return self.post("/v1/long_press", payload)

    def double_tap(
        self,
        path: str = "",
        ref: str = "",
        snapshot_id: str = "",
        x: int | None = None,
        y: int | None = None,
        interval_ms: int = 90,
        expected_package: str = "",
        display_id: int = 0,
        window_id: int = -1,
    ) -> dict[str, Any]:
        payload = self._target_payload(path, ref, snapshot_id, display_id, window_id, expected_package)
        payload["interval_ms"] = int(interval_ms)
        if x is not None and y is not None:
            payload["x"] = int(x)
            payload["y"] = int(y)
        return self.post("/v1/double_tap", payload)

    def drag(
        self,
        x1: int,
        y1: int,
        x2: int,
        y2: int,
        hold_ms: int = 350,
        duration_ms: int = 500,
        display_id: int = 0,
        expected_package: str = "",
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "x1": int(x1), "y1": int(y1), "x2": int(x2), "y2": int(y2),
            "hold_ms": int(hold_ms), "duration_ms": int(duration_ms),
        }
        if display_id > 0:
            payload["display_id"] = int(display_id)
        if expected_package:
            payload["expected_package"] = expected_package
        return self._post_optional("/v1/drag", payload)

    def pinch(
        self,
        cx: int,
        cy: int,
        start_radius: int,
        end_radius: int,
        duration_ms: int = 400,
        display_id: int = 0,
        expected_package: str = "",
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "cx": int(cx), "cy": int(cy),
            "start_radius": int(start_radius), "end_radius": int(end_radius),
            "duration_ms": int(duration_ms),
        }
        if display_id > 0:
            payload["display_id"] = int(display_id)
        if expected_package:
            payload["expected_package"] = expected_package
        return self._post_optional("/v1/pinch", payload)

    def assert_package(self, package: str, timeout_ms: int = 0, display_id: int = 0) -> dict[str, Any]:
        payload: dict[str, Any] = {"package": package, "timeout_ms": int(timeout_ms)}
        if display_id > 0:
            payload["display_id"] = int(display_id)
        return self.post("/v1/assert_package", payload)

    # --- Event Bus & Notifications v2 ---

    def events_recent(
        self, since_seq: int = 0, limit: int = 50, types: str = "", package: str = ""
    ) -> dict[str, Any]:
        qs = f"since_seq={int(since_seq)}&limit={int(limit)}"
        if types:
            qs += f"&types={urllib.parse.quote(types)}"
        if package:
            qs += f"&package={urllib.parse.quote(package)}"
        return self.get(f"/v1/events/recent?{qs}")

    def events_wait(
        self,
        since_seq: int | None = None,
        types: list[str] | None = None,
        package: str = "",
        text: str = "",
        timeout_ms: int = 5000,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {"timeout_ms": int(timeout_ms)}
        if since_seq is not None:
            payload["since_seq"] = int(since_seq)
        if types:
            payload["types"] = types
        if package:
            payload["package"] = package
        if text:
            payload["text"] = text
        return self.post("/v1/events/wait", payload)

    def recent_notifications(self, limit: int = 50) -> dict[str, Any]:
        return self.get(f"/v1/notifications/recent?limit={int(limit)}")

    def active_notifications(self, limit: int = 50) -> dict[str, Any]:
        return self._get_optional(f"/v1/notifications/active?limit={int(limit)}")

    def notification_action(
        self, key: str, action_index: int = -1, reply_text: str | None = None
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {"key": key, "action_index": int(action_index)}
        if reply_text is not None:
            payload["reply_text"] = reply_text
        return self._post_optional("/v1/notifications/action", payload)

    def notification_dismiss(self, key: str) -> dict[str, Any]:
        return self._post_optional("/v1/notifications/dismiss", {"key": key})

    # --- Vault ---

    def vault_names(self) -> list[str]:
        return list(self.get("/v1/vault/names").get("names", []))

    def vault_put(self, name: str, value: str) -> dict[str, Any]:
        return self.post("/v1/vault/put", {"name": name, "value": value})

    def vault_get(self, name: str) -> str | None:
        val = self.post("/v1/vault/get", {"name": name}).get("value")
        return None if val is None else str(val)

    def vault_delete(self, name: str) -> dict[str, Any]:
        return self.post("/v1/vault/delete", {"name": name})

    # --- Clipboard, Type, Paste, Batch ---

    def type_text(self, text: str, expected_package: str = "", display_id: int = 0) -> dict[str, Any]:
        payload: dict[str, Any] = {"text": text}
        if expected_package:
            payload["expected_package"] = expected_package
        if display_id > 0:
            payload["display_id"] = int(display_id)
        return self.post("/v1/type", payload)

    def paste(self, text: str | None = None, expected_package: str = "", display_id: int = 0) -> dict[str, Any]:
        payload: dict[str, Any] = {}
        if text is not None:
            payload["text"] = text
        if expected_package:
            payload["expected_package"] = expected_package
        if display_id > 0:
            payload["display_id"] = int(display_id)
        try:
            return self.post("/v1/paste", payload)
        except CompanionBridgeError as exc:
            if "HTTP 404" in str(exc) and text is not None:
                return self.type_text(text)
            raise

    def get_clipboard(self) -> str:
        return str(self.get("/v1/clipboard").get("text", ""))

    def set_clipboard(self, text: str) -> dict[str, Any]:
        return self.post("/v1/clipboard", {"text": text})

    def batch(
        self,
        steps: list[dict[str, Any]],
        expected_package: str = "",
        snapshot_id: str = "",
        strict_generation: bool = False,
        display_id: int = 0,
        window_id: int = -1,
        auto_heal: bool = False,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {"steps": steps}
        if expected_package:
            payload["expected_package"] = expected_package
        if snapshot_id:
            payload["snapshot_id"] = snapshot_id
        if strict_generation:
            payload["strict_generation"] = True
        if display_id > 0:
            payload["display_id"] = int(display_id)
        if window_id > 0:
            payload["window_id"] = int(window_id)
        if auto_heal:
            payload["auto_heal"] = True
        try:
            return self.post("/v1/batch", payload)
        except CompanionBridgeError as exc:
            if "HTTP 404" not in str(exc):
                raise
        results: list[dict[str, Any]] = []
        all_ok = True
        for step in steps:
            action = str(step.get("action", ""))
            entry: dict[str, Any] = {"action": action, "ok": False}
            try:
                if action == "open":
                    self.open_app(str(step["package"]))
                elif action == "tap":
                    self.tap(int(step["x"]), int(step["y"]))
                elif action == "click":
                    self.click(str(step["path"]))
                elif action == "click_text":
                    self.click_text(str(step.get("text", "")), str(step.get("view_id", "")), int(step.get("timeout_ms", 3000)))
                elif action == "scroll":
                    self.scroll(str(step.get("direction", "forward")))
                elif action == "paste":
                    self.paste(step.get("text"))
                elif action == "type":
                    self.type_text(str(step.get("text", "")))
                elif action == "set_text":
                    self.set_text(str(step["path"]), str(step.get("text", "")))
                elif action == "ui_compact":
                    entry["ui"] = self.ui_compact()
                elif action == "swipe":
                    self.swipe(int(step["x1"]), int(step["y1"]), int(step["x2"]), int(step["y2"]), int(step.get("duration_ms", 350)))
                elif action == "back":
                    self.back()
                elif action == "home":
                    self.home()
                elif action == "sleep":
                    time.sleep(max(0.05, min(5.0, float(step.get("ms", 500)) / 1000.0)))
                elif action == "ui":
                    entry["ui"] = self.ui_tree()
                else:
                    raise CompanionBridgeError(f"Unknown batch action: {action}")
                entry["ok"] = True
            except Exception as err:
                entry["error"] = str(err)
                all_ok = False
                results.append(entry)
                if step.get("stop_on_error", True):
                    break
                continue
            results.append(entry)
        return {"ok": all_ok, "results": results, "fallback": True}

    # --- WebView, HITL, Session, Flags ---

    def open_url(self, url: str) -> dict[str, Any]:
        return self.post("/v1/url", {"url": url})

    def browser_navigate(self, url: str) -> dict[str, Any]:
        return self.post("/v1/browser/navigate", {"url": url})

    def browser_evaluate(self, script: str) -> Any:
        return self.post("/v1/browser/evaluate", {"script": script}).get("value")

    def browser_click(self, selector: str) -> dict[str, Any]:
        return self.post("/v1/browser/click", {"selector": selector})

    def browser_fill(self, selector: str, value: str) -> dict[str, Any]:
        return self.post("/v1/browser/fill", {"selector": selector, "value": value})

    def browser_state(self) -> dict[str, Any]:
        return self.get("/v1/browser/state")

    def browser_snapshot(self) -> list[dict[str, Any]]:
        res = self.get("/v1/browser/snapshot")
        raw = res.get("value")
        if isinstance(raw, str):
            try:
                parsed = json.loads(raw)
                if isinstance(parsed, str):
                    parsed = json.loads(parsed)
                if isinstance(parsed, list):
                    return parsed
            except json.JSONDecodeError:
                pass
        return []

    def browser_wait(self, selector: str = "", text: str = "", timeout_ms: int = 8000) -> dict[str, Any]:
        payload: dict[str, Any] = {"timeout_ms": int(timeout_ms)}
        if selector:
            payload["selector"] = selector
        if text:
            payload["text"] = text
        return self.post("/v1/browser/wait", payload)

    def browser_back(self) -> dict[str, Any]:
        return self.post("/v1/browser/back", {})

    def browser_forward(self) -> dict[str, Any]:
        return self.post("/v1/browser/forward", {})

    def browser_reload(self) -> dict[str, Any]:
        return self.post("/v1/browser/reload", {})

    def execution_state(self, logs: int = 25) -> dict[str, Any]:
        return self._get_optional(f"/v1/execution/state?logs={int(logs)}")

    def execution_transition(self, action: str, **kwargs: Any) -> dict[str, Any]:
        payload: dict[str, Any] = {"action": action}
        payload.update(kwargs)
        return self._post_optional("/v1/execution/transition", payload)

    def browser_gate_check(self) -> dict[str, Any]:
        return self._get_optional("/v1/browser/gate_check")

    def session_status(self) -> dict[str, Any]:
        return self._get_optional("/v1/session/status")

    def session_flush(self) -> dict[str, Any]:
        return self._post_optional("/v1/session/flush", {})

    def feature_flags(self) -> dict[str, Any]:
        return self._get_optional("/v1/config/flags")

    def set_feature_flags(self, flags: dict[str, bool]) -> dict[str, Any]:
        return self._post_optional("/v1/config/flags", {"flags": flags})

    def runtime_start(self) -> dict[str, Any]:
        return self.post("/v1/runtime/start", {})

    def runtime_stop(self) -> dict[str, Any]:
        return self.post("/v1/runtime/stop", {})

    # --- Shizuku Persistent Shell Bridge ---

    def shizuku_status(self) -> dict[str, Any]:
        return self.get("/v1/shizuku/status")

    def shizuku_reconnect(self, timeout_ms: int = 5000) -> dict[str, Any]:
        effective_timeout = max(self.timeout, (max(500, int(timeout_ms)) / 1000.0) + 5.0)
        return self.post(
            "/v1/shizuku/reconnect",
            {"timeout_ms": int(timeout_ms)},
            timeout=effective_timeout,
        )

    def shizuku_request_permission(self) -> dict[str, Any]:
        return self.post("/v1/shizuku/request_permission", {})

    def shizuku_exec(
        self,
        command: str,
        timeout_ms: int = 10000,
        max_output_bytes: int = 65536,
    ) -> dict[str, Any]:
        effective_timeout = max(self.timeout, (max(200, int(timeout_ms)) / 1000.0) + 5.0)
        return self.post(
            "/v1/shizuku/exec",
            {
                "command": command,
                "timeout_ms": int(timeout_ms),
                "max_output_bytes": int(max_output_bytes),
            },
            timeout=effective_timeout,
        )

    # --- 12 Native Termux:API-equivalent Capabilities (#1322) ---

    def native_battery(self) -> dict[str, Any]:
        return self.get("/v1/native/battery")

    def native_wakelock_status(self) -> dict[str, Any]:
        return self.get("/v1/native/wakelock")

    def native_wakelock_acquire(
        self, duration_ms: int = 60000, level: str = "partial", tag: str = "default"
    ) -> dict[str, Any]:
        return self.post(
            "/v1/native/wakelock/acquire",
            {"duration_ms": int(duration_ms), "level": level, "tag": tag},
        )

    def native_wakelock_release(self) -> dict[str, Any]:
        return self.post("/v1/native/wakelock/release", {})

    def native_wifi(self) -> dict[str, Any]:
        return self.get("/v1/native/wifi")

    def native_notifications_list(self) -> dict[str, Any]:
        return self.get("/v1/native/notifications")

    def native_notification_post(
        self,
        content: str,
        title: str = "Autamedica Companion",
        notification_id: str = "",
        priority: str = "default",
        ongoing: bool = False,
        auto_cancel: bool = True,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "title": title,
            "content": content,
            "priority": priority,
            "ongoing": bool(ongoing),
            "auto_cancel": bool(auto_cancel),
        }
        if notification_id:
            payload["id"] = notification_id
        return self.post("/v1/native/notifications/post", payload)

    def native_notification_cancel(
        self, notification_id: str = "", cancel_all: bool = False
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {"all": bool(cancel_all)}
        if notification_id:
            payload["id"] = notification_id
        return self.post("/v1/native/notifications/cancel", payload)

    def native_clipboard_get(
        self, require_approval: bool = False, approval_reason: str = ""
    ) -> dict[str, Any]:
        params: list[str] = []
        if require_approval:
            params.append("require_approval=1")
        if approval_reason:
            params.append(f"approval_reason={urllib.parse.quote(approval_reason)}")
        qs = ("?" + "&".join(params)) if params else ""
        return self.get(f"/v1/native/clipboard{qs}")

    def native_clipboard_set(
        self,
        text: str,
        require_approval: bool = False,
        approval_reason: str = "",
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {"text": text}
        if require_approval:
            payload["require_approval"] = True
        if approval_reason:
            payload["approval_reason"] = approval_reason
        return self.post("/v1/native/clipboard", payload)

    def native_dialog(
        self,
        dialog_type: str = "confirm",
        title: str = "Autamedica Companion",
        message: str = "",
        timeout_ms: int = 30000,
        **extra: Any,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "type": dialog_type,
            "title": title,
            "message": message,
            "timeout_ms": int(timeout_ms),
        }
        payload.update(extra)
        effective_timeout = max(self.timeout, (max(1000, int(timeout_ms)) / 1000.0) + 5.0)
        return self.post("/v1/native/dialog", payload, timeout=effective_timeout)

    def native_camera_list(self) -> dict[str, Any]:
        return self.get("/v1/native/camera/list")

    def native_camera_capture(
        self,
        facing: str = "back",
        quality: int = 85,
        max_width: int = 1920,
        timeout_ms: int = 15000,
        include_base64: bool = False,
        require_approval: bool = False,
        camera_id: str = "",
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "facing": facing,
            "quality": int(quality),
            "max_width": int(max_width),
            "timeout_ms": int(timeout_ms),
            "include_base64": bool(include_base64),
            "require_approval": bool(require_approval),
        }
        if camera_id:
            payload["camera_id"] = camera_id
        effective_timeout = max(self.timeout, (max(2000, int(timeout_ms)) / 1000.0) + 10.0)
        return self.post("/v1/native/camera/capture", payload, timeout=effective_timeout)

    def native_camera_download(self, photo_id: str, out_path: Path) -> Path:
        qs = f"?id={urllib.parse.quote(photo_id)}"
        status, _, data = self._request_raw("GET", f"/v1/native/camera/photo{qs}")
        if status >= 400:
            err_body = data.decode("utf-8", errors="replace")
            raise CompanionBridgeError(f"GET /v1/native/camera/photo{qs} failed with HTTP {status}: {err_body}")
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_bytes(data)
        return out_path

    def native_location(
        self,
        accuracy: str = "high",
        timeout_ms: int = 15000,
        max_age_ms: int = 0,
        fallback_last_known: bool = False,
        require_approval: bool = False,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "accuracy": accuracy,
            "timeout_ms": int(timeout_ms),
            "max_age_ms": int(max_age_ms),
            "fallback_last_known": bool(fallback_last_known),
            "require_approval": bool(require_approval),
        }
        effective_timeout = max(self.timeout, (max(1000, int(timeout_ms)) / 1000.0) + 10.0)
        return self.post("/v1/native/location", payload, timeout=effective_timeout)

    def native_jobs_list(self, limit: int = 50) -> dict[str, Any]:
        return self.get(f"/v1/native/jobs?limit={int(limit)}")

    def native_job_schedule(
        self,
        job_id: str = "",
        mode: str = "once",
        delay_ms: int = 5000,
        interval_ms: int = 0,
        action_type: str = "record",
        payload: dict[str, Any] | None = None,
        network: str = "none",
        requires_charging: bool = False,
        requires_battery_not_low: bool = False,
        requires_device_idle: bool = False,
        persisted: bool = True,
    ) -> dict[str, Any]:
        body: dict[str, Any] = {
            "mode": mode,
            "delay_ms": int(delay_ms),
            "action_type": action_type,
            "network": network,
            "requires_charging": bool(requires_charging),
            "requires_battery_not_low": bool(requires_battery_not_low),
            "requires_device_idle": bool(requires_device_idle),
            "persisted": bool(persisted),
        }
        if job_id:
            body["job_id"] = job_id
        if interval_ms > 0:
            body["interval_ms"] = int(interval_ms)
        if payload is not None:
            body["payload"] = payload
        return self.post("/v1/native/jobs/schedule", body)

    def native_job_cancel(self, job_id: str = "", cancel_all: bool = False) -> dict[str, Any]:
        body: dict[str, Any] = {"all": bool(cancel_all)}
        if job_id:
            body["job_id"] = job_id
        return self.post("/v1/native/jobs/cancel", body)

    def native_toast(self, text: str, duration: str = "short") -> dict[str, Any]:
        return self.post("/v1/native/toast", {"text": text, "duration": duration})

    def native_vibrate(
        self,
        duration_ms: int = 200,
        pattern_ms: list[int] | None = None,
        amplitude: int = -1,
    ) -> dict[str, Any]:
        body: dict[str, Any] = {"duration_ms": int(duration_ms), "amplitude": int(amplitude)}
        if pattern_ms is not None:
            body["pattern_ms"] = [int(x) for x in pattern_ms]
        return self.post("/v1/native/vibrate", body)

    def native_vibrate_cancel(self) -> dict[str, Any]:
        return self.post("/v1/native/vibrate/cancel", {})

    def native_approval_status(self) -> dict[str, Any]:
        return self.get("/v1/native/approval/status")

    def native_approval_request(
        self,
        title: str = "Aprobación requerida",
        description: str = "Confirmá en el dispositivo para continuar.",
        method: str = "auto",
        require_biometric_only: bool = False,
        timeout_ms: int = 30000,
    ) -> dict[str, Any]:
        effective_timeout = max(self.timeout, (max(2000, int(timeout_ms)) / 1000.0) + 5.0)
        return self.post(
            "/v1/native/approval",
            {
                "title": title,
                "description": description,
                "method": method,
                "require_biometric_only": bool(require_biometric_only),
                "timeout_ms": int(timeout_ms),
            },
            timeout=effective_timeout,
        )

    def native_permissions(self) -> dict[str, Any]:
        return self.get("/v1/native/permissions")

    def native_permissions_request(
        self, capability: str = "", permissions: list[str] | None = None, timeout_ms: int = 30000
    ) -> dict[str, Any]:
        body: dict[str, Any] = {"timeout_ms": int(timeout_ms)}
        if capability:
            body["capability"] = capability
        if permissions:
            body["permissions"] = list(permissions)
        effective_timeout = max(self.timeout, (max(1000, int(timeout_ms)) / 1000.0) + 5.0)
        return self.post("/v1/native/permissions/request", body, timeout=effective_timeout)

    def native_audit(self, limit: int = 50, capability: str = "") -> dict[str, Any]:
        qs = f"limit={int(limit)}"
        if capability:
            qs += f"&capability={urllib.parse.quote(capability)}"
        return self.get(f"/v1/native/audit?{qs}")

    def is_screen_ready(self) -> bool:
        h = self.health()
        return bool(h.get("screenInteractive", True)) and not bool(h.get("deviceLocked", False))

    # --- Navigation & Gestures ---

    def open_app(self, package: str = AUTAMEDICA_PACKAGE, display_id: int = 0) -> dict[str, Any]:
        payload: dict[str, Any] = {"package": package}
        if display_id > 0:
            payload["display_id"] = int(display_id)
        return self.post("/v1/open", payload)

    def tap(self, x: int, y: int, display_id: int = 0, expected_package: str = "") -> dict[str, Any]:
        payload: dict[str, Any] = {"x": int(x), "y": int(y)}
        if display_id > 0:
            payload["display_id"] = int(display_id)
        if expected_package:
            payload["expected_package"] = expected_package
        return self.post("/v1/tap", payload)

    def tap_ratio(self, rx: float, ry: float) -> dict[str, Any]:
        if self._screen_size is None:
            raise CompanionBridgeError("Screen size unknown. Take a screenshot before calling tap_ratio().")
        return self.tap(int(self._screen_size.width * rx), int(self._screen_size.height * ry))

    def global_action(self, name: str, expected_package: str = "") -> dict[str, Any]:
        payload: dict[str, Any] = {"name": name}
        if expected_package:
            payload["expected_package"] = expected_package
        return self._post_optional("/v1/global_action", payload)

    def back(self, expected_package: str = "") -> dict[str, Any]:
        payload = {"expected_package": expected_package} if expected_package else {}
        return self.post("/v1/back", payload)

    def home(self, expected_package: str = "") -> dict[str, Any]:
        payload = {"expected_package": expected_package} if expected_package else {}
        return self.post("/v1/home", payload)

    def recents(self, expected_package: str = "") -> dict[str, Any]:
        payload = {"expected_package": expected_package} if expected_package else {}
        return self.post("/v1/recents", payload)

    def open_notifications(self) -> dict[str, Any]:
        return self.post("/v1/notifications", {})

    def return_to_termux(self) -> dict[str, Any]:
        try:
            return self.open_app(TERMUX_PACKAGE)
        except CompanionBridgeError:
            return self.home()

    def notify(self, message: str, title: str = "Autamedica E2E", ongoing: bool = True) -> None:
        cmd = [
            "termux-notification", "--id", "autamedica-e2e", "--title", title, "--content", message,
        ]
        if ongoing:
            cmd.append("--ongoing")
        try:
            subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        except Exception:
            pass

    def start_keep_awake(self, interval_s: float = 12.0) -> None:
        try:
            subprocess.run(["termux-wake-lock"], timeout=2.0, check=False, capture_output=True)
        except Exception:
            pass
        self._keep_awake_stop = threading.Event()

        def _loop() -> None:
            while not self._keep_awake_stop.wait(interval_s):
                self.keep_awake()

        self._keep_awake_thread = threading.Thread(target=_loop, daemon=True)
        self._keep_awake_thread.start()

    def stop_keep_awake(self) -> None:
        ev = getattr(self, "_keep_awake_stop", None)
        if ev is not None:
            ev.set()
        try:
            subprocess.run(["termux-wake-unlock"], timeout=2.0, check=False, capture_output=True)
        except Exception:
            pass

    def swipe(
        self,
        x1: int,
        y1: int,
        x2: int,
        y2: int,
        duration_ms: int = 350,
        display_id: int = 0,
        expected_package: str = "",
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "x1": int(x1), "y1": int(y1), "x2": int(x2), "y2": int(y2), "duration_ms": int(duration_ms),
        }
        if display_id > 0:
            payload["display_id"] = int(display_id)
        if expected_package:
            payload["expected_package"] = expected_package
        return self.post("/v1/swipe", payload)

    def scroll_down(self, duration_ms: int = 380) -> dict[str, Any]:
        w = self._screen_size.width if self._screen_size else 1080
        h = self._screen_size.height if self._screen_size else 2400
        return self.swipe(w // 2, int(h * 0.72), w // 2, int(h * 0.28), duration_ms)

    def scroll_up(self, duration_ms: int = 380) -> dict[str, Any]:
        w = self._screen_size.width if self._screen_size else 1080
        h = self._screen_size.height if self._screen_size else 2400
        return self.swipe(w // 2, int(h * 0.30), w // 2, int(h * 0.74), duration_ms)

    def keep_awake(self) -> None:
        x = (self._screen_size.width // 2) if self._screen_size else 540
        try:
            self.tap(x, 40)
        except CompanionBridgeError:
            pass

    def wait_and_capture(self, out_path: Path, delay_s: float = 2.0) -> tuple[Path, ScreenSize, float]:
        if delay_s > 0:
            time.sleep(delay_s)
        t0 = time.monotonic()
        path, size = self.screenshot(out_path)
        elapsed_ms = (time.monotonic() - t0) * 1000.0
        return path, size, elapsed_ms


def parse_png_dimensions(data: bytes) -> ScreenSize:
    if len(data) < 24 or data[:8] != b"\x89PNG\r\n\x1a\n":
        raise CompanionBridgeError("Captured screenshot is not a valid PNG image")
    width, height = struct.unpack(">II", data[16:24])
    return ScreenSize(width=width, height=height)
