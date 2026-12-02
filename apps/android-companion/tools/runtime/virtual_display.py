#!/usr/bin/env python3
"""Second Virtual Display controller over local Wireless ADB for Autamedica Android.

Allows agents to launch and drive Android apps (Autamedica, LinkedIn, etc.) on an
isolated secondary VirtualDisplay (displayId > 0) while the user continues using
the phone's primary display (displayId = 0) completely undisturbed.

Works standalone over local ADB (`127.0.0.1:<port>`) and integrates seamlessly with
Companion Bridge v0.6.0 (`GET /v1/ui/compact?display_id=<id>` & `/v1/displays`)
for sub-50ms semantic UI trees on the virtual display.
"""

from __future__ import annotations

import argparse
import json
import re
import shlex
import subprocess
import sys
import time
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any

ADB_TARGET_FILE = Path("/root/.local/share/autamedica-android/adb.target")
DEFAULT_WIDTH = 1080
DEFAULT_HEIGHT = 2400
DEFAULT_DENSITY = 420


class VirtualDisplayError(RuntimeError):
    """Raised when ADB or VirtualDisplay operations fail."""


@dataclass
class DisplayInfo:
    display_id: int
    name: str
    width: int
    height: int
    density: int
    display_type: str = ""
    state: str = ""
    unique_id: str = ""
    sf_display_id: str = ""

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def _run_adb(
    args: list[str],
    serial: str | None = None,
    timeout: float = 15.0,
    binary: bool = False,
) -> subprocess.CompletedProcess[Any]:
    cmd = ["adb"]
    if serial:
        cmd.extend(["-s", serial])
    cmd.extend(args)
    try:
        return subprocess.run(
            cmd,
            capture_output=True,
            text=not binary,
            timeout=timeout,
            check=False,
        )
    except FileNotFoundError as exc:
        raise VirtualDisplayError(
            "adb binary not found. Install with: apt-get install -y android-tools-adb"
        ) from exc
    except subprocess.TimeoutExpired as exc:
        raise VirtualDisplayError(f"adb command timed out ({timeout}s): {' '.join(cmd)}") from exc


def parse_dumpsys_displays(dumpsys_text: str) -> list[DisplayInfo]:
    """Parse logical DisplayInfo entries from `dumpsys display` (order/locale independent)."""
    displays: dict[int, DisplayInfo] = {}

    for line in dumpsys_text.splitlines():
        if "mBaseDisplayInfo=DisplayInfo{" not in line:
            continue
        start = line.find("DisplayInfo{")
        body = line[start + len("DisplayInfo{") :]
        did_m = re.search(r'displayId\s+(\d+)', body)
        if not did_m:
            continue
        did = int(did_m.group(1))
        name_m = re.search(r'"([^"]+)"', body)
        real_m = re.search(r'real\s+(\d+)\s*x\s*(\d+)', body)
        app_m = re.search(r'app\s+(\d+)\s*x\s*(\d+)', body)
        dpi_m = re.search(r'density\s+(\d+)', body)
        type_m = re.search(r'type\s+([A-Z_]+)', body)
        state_m = re.search(r'state\s+([A-Z_]+)', body)
        unique_m = re.search(r'uniqueId\s+"([^"]+)"', body)
        size_m = real_m or app_m
        displays[did] = DisplayInfo(
            display_id=did,
            name=name_m.group(1) if name_m else f"Display #{did}",
            width=int(size_m.group(1)) if size_m else 0,
            height=int(size_m.group(2)) if size_m else 0,
            density=int(dpi_m.group(1)) if dpi_m else 0,
            display_type=type_m.group(1) if type_m else "",
            state=state_m.group(1) if state_m else "",
            unique_id=unique_m.group(1) if unique_m else "",
        )

    return [displays[k] for k in sorted(displays.keys())]


def parse_surfaceflinger_display_ids(sf_text: str) -> dict[str, str]:
    """Map display name (e.g. 'Overlay #1') -> SurfaceFlinger numeric ID for `screencap -d`."""
    mapping: dict[str, str] = {}
    # Example: Display 4619827259835644672 (HWC display 0): displayName="Built-in Screen"
    # Example: Display 1152921504606846976 (Virtual display): displayName="Overlay #1"
    for line in sf_text.splitlines():
        m = re.search(r"Display\s+(\d+)\b.*?(?:displayName=|name=)\"([^\"]+)\"", line)
        if m:
            mapping[m.group(2)] = m.group(1)
    return mapping


def _escape_input_text(text: str) -> str:
    """Escape text for `adb shell input text` (spaces become %s)."""
    # Restrict to safe printable characters; replace spaces with %s and shell-escape
    cleaned = text.replace("\n", " ").replace("\r", "")
    escaped = cleaned.replace(" ", "%s")
    return shlex.quote(escaped)


class VirtualDisplayController:
    """Manage a secondary Android VirtualDisplay via local Wireless ADB."""

    def __init__(self, serial: str | None = None) -> None:
        self._explicit_serial = serial

    def _saved_target(self) -> str | None:
        if ADB_TARGET_FILE.exists():
            val = ADB_TARGET_FILE.read_text(encoding="utf-8").strip()
            return val or None
        return None

    def _save_target(self, target: str) -> None:
        ADB_TARGET_FILE.parent.mkdir(parents=True, exist_ok=True)
        ADB_TARGET_FILE.write_text(target.strip() + "\n", encoding="utf-8")
        try:
            ADB_TARGET_FILE.chmod(0o600)
        except OSError:
            pass

    def devices(self) -> list[dict[str, str]]:
        res = _run_adb(["devices", "-l"], timeout=8.0)
        if res.returncode != 0:
            raise VirtualDisplayError(res.stderr.strip() or res.stdout.strip())
        out: list[dict[str, str]] = []
        for line in res.stdout.splitlines()[1:]:
            line = line.strip()
            if not line or line.startswith("*"):
                continue
            parts = line.split()
            if len(parts) >= 2:
                out.append({
                    "serial": parts[0],
                    "state": parts[1],
                    "detail": " ".join(parts[2:]),
                })
        return out

    def resolve_serial(self) -> str:
        if self._explicit_serial:
            return self._explicit_serial
        devs = [d for d in self.devices() if d["state"] == "device"]
        if not devs:
            saved = self._saved_target()
            if saved:
                _run_adb(["connect", saved], timeout=8.0)
                devs = [d for d in self.devices() if d["state"] == "device"]
        if not devs:
            raise VirtualDisplayError(
                "No connected ADB device. Enable Wireless Debugging on your Xiaomi, "
                "pair once with vdisplay_adb_pair(host_port, code), then connect with vdisplay_adb_connect(host_port)."
            )
        # Prefer localhost wireless ADB if multiple devices exist
        for d in devs:
            if d["serial"].startswith("127.0.0.1:") or d["serial"].startswith("localhost:"):
                return d["serial"]
        return devs[0]["serial"]

    def pair(self, host_port: str, code: str) -> dict[str, Any]:
        target = host_port.strip()
        if ":" not in target:
            target = f"127.0.0.1:{target}"
        res = _run_adb(["pair", target, code.strip()], timeout=20.0)
        output = (res.stdout + "\n" + res.stderr).strip()
        ok = res.returncode == 0 and "successfully paired" in output.lower()
        return {"ok": ok, "target": target, "output": output}

    def connect(self, host_port: str) -> dict[str, Any]:
        target = host_port.strip()
        if ":" not in target:
            target = f"127.0.0.1:{target}"
        res = _run_adb(["connect", target], timeout=12.0)
        output = (res.stdout + "\n" + res.stderr).strip()
        ok = res.returncode == 0 and ("connected to" in output.lower() or "already connected" in output.lower())
        if ok:
            self._save_target(target)
        return {"ok": ok, "target": target, "output": output, "devices": self.devices()}

    def shell(self, command: str, timeout: float = 15.0) -> str:
        serial = self.resolve_serial()
        res = _run_adb(["shell", command], serial=serial, timeout=timeout)
        if res.returncode != 0:
            err = (res.stderr or res.stdout or "").strip()
            raise VirtualDisplayError(f"adb shell failed ({res.returncode}): {err}")
        return res.stdout

    def list_displays(self) -> list[DisplayInfo]:
        raw = self.shell("dumpsys display", timeout=12.0)
        displays = parse_dumpsys_displays(raw)
        try:
            sf_raw = self.shell("dumpsys SurfaceFlinger --display-id", timeout=8.0)
            sf_map = parse_surfaceflinger_display_ids(sf_raw)
            for d in displays:
                if d.name in sf_map:
                    d.sf_display_id = sf_map[d.name]
        except VirtualDisplayError:
            pass
        return displays

    def find_virtual_display(self) -> DisplayInfo | None:
        for d in self.list_displays():
            if d.display_id > 0 and (
                d.display_type in ("OVERLAY", "VIRTUAL")
                or "overlay" in d.name.lower()
                or "virtual" in d.name.lower()
            ):
                return d
        for d in self.list_displays():
            if d.display_id > 0:
                return d
        return None

    def _require_virtual_display_id(self, display_id: int | None, allow_primary: bool = False) -> int:
        if display_id is not None:
            if display_id == 0 and not allow_primary:
                raise VirtualDisplayError(
                    "Refusing to touch primary display (display_id=0). Create a virtual display first or pass allow_primary=True."
                )
            return int(display_id)
        vd = self.find_virtual_display()
        if vd is None:
            raise VirtualDisplayError("No active virtual display found. Call create() first.")
        return vd.display_id

    def create(
        self,
        width: int = DEFAULT_WIDTH,
        height: int = DEFAULT_HEIGHT,
        density: int = DEFAULT_DENSITY,
        secure: bool = True,
        own_content_only: bool = True,
        timeout_s: float = 6.0,
    ) -> dict[str, Any]:
        w = max(360, min(2160, int(width)))
        h = max(640, min(3840, int(height)))
        dpi = max(120, min(640, int(density)))

        # Enable resizable activities so apps launch cleanly on secondary displays in MIUI
        try:
            self.shell("settings put global force_resizable_activities 1")
            self.shell("settings put global enable_freeform_support 1")
        except VirtualDisplayError:
            pass

        flags = []
        if secure:
            flags.append("secure")
        if own_content_only:
            flags.append("own_content_only")
        spec = f"{w}x{h}/{dpi}" + ("," + ",".join(flags) if flags else "")

        self.shell(f"settings put global overlay_display_devices {shlex.quote(spec)}")

        deadline = time.monotonic() + timeout_s
        while time.monotonic() < deadline:
            vd = self.find_virtual_display()
            if vd is not None:
                return {
                    "ok": True,
                    "spec": spec,
                    "display": vd.to_dict(),
                }
            time.sleep(0.35)

        # Retry without flags on strict ROMs that reject own_content_only
        if flags:
            simple_spec = f"{w}x{h}/{dpi}"
            self.shell(f"settings put global overlay_display_devices {shlex.quote(simple_spec)}")
            deadline = time.monotonic() + timeout_s
            while time.monotonic() < deadline:
                vd = self.find_virtual_display()
                if vd is not None:
                    return {
                        "ok": True,
                        "spec": simple_spec,
                        "display": vd.to_dict(),
                    }
                time.sleep(0.35)

        raise VirtualDisplayError(
            f"Overlay display did not appear within {timeout_s}s after setting overlay_display_devices={spec}"
        )

    def destroy(self) -> dict[str, Any]:
        self.shell("settings delete global overlay_display_devices")
        time.sleep(0.4)
        remaining = self.find_virtual_display()
        return {"ok": remaining is None, "remainingVirtualDisplay": remaining.to_dict() if remaining else None}

    def launch_app(self, package: str, display_id: int | None = None) -> dict[str, Any]:
        pkg = package.strip()
        if not re.match(r"^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)+$", pkg):
            raise VirtualDisplayError(f"Invalid Android package name: {pkg}")
        did = self._require_virtual_display_id(display_id)

        component = ""
        try:
            resolved = self.shell(f"cmd package resolve-activity --brief {shlex.quote(pkg)}")
            for line in reversed(resolved.splitlines()):
                line = line.strip()
                if "/" in line and pkg in line:
                    component = line
                    break
        except VirtualDisplayError:
            pass

        if component:
            out = self.shell(
                f"am start --display {did} -W -f 0x10000000 -n {shlex.quote(component)}",
                timeout=15.0,
            )
        else:
            out = self.shell(
                f"am start --display {did} -W -a android.intent.action.MAIN "
                f"-c android.intent.category.LAUNCHER {shlex.quote(pkg)}",
                timeout=15.0,
            )
        ok = "Error:" not in out and "Exception" not in out
        return {"ok": ok, "package": pkg, "component": component, "displayId": did, "output": out.strip()}

    def tap(self, x: int, y: int, display_id: int | None = None) -> dict[str, Any]:
        did = self._require_virtual_display_id(display_id)
        self.shell(f"input -d {did} tap {int(x)} {int(y)}")
        return {"ok": True, "displayId": did, "x": int(x), "y": int(y)}

    def swipe(
        self,
        x1: int,
        y1: int,
        x2: int,
        y2: int,
        duration_ms: int = 300,
        display_id: int | None = None,
    ) -> dict[str, Any]:
        did = self._require_virtual_display_id(display_id)
        dur = max(50, min(5000, int(duration_ms)))
        self.shell(f"input -d {did} swipe {int(x1)} {int(y1)} {int(x2)} {int(y2)} {dur}")
        return {"ok": True, "displayId": did}

    def text(self, value: str, display_id: int | None = None) -> dict[str, Any]:
        did = self._require_virtual_display_id(display_id)
        self.shell(f"input -d {did} text {_escape_input_text(value)}")
        return {"ok": True, "displayId": did, "length": len(value)}

    def keyevent(self, keycode: str | int, display_id: int | None = None) -> dict[str, Any]:
        did = self._require_virtual_display_id(display_id)
        kc = str(keycode).strip()
        if not re.match(r"^[A-Z0-9_]+$", kc):
            raise VirtualDisplayError(f"Invalid keycode: {kc}")
        self.shell(f"input -d {did} keyevent {kc}")
        return {"ok": True, "displayId": did, "keycode": kc}

    def screenshot(self, out_path: Path, display_id: int | None = None) -> dict[str, Any]:
        did = self._require_virtual_display_id(display_id)
        serial = self.resolve_serial()
        displays = self.list_displays()
        target = next((d for d in displays if d.display_id == did), None)

        candidates: list[str] = []
        if target and target.sf_display_id:
            candidates.append(target.sf_display_id)
        candidates.append(str(did))

        last_err = ""
        for cand in candidates:
            res = _run_adb(["exec-out", "screencap", "-d", cand, "-p"], serial=serial, timeout=15.0, binary=True)
            if res.returncode == 0 and res.stdout and res.stdout[:8] == b"\x89PNG\r\n\x1a\n":
                out_path.parent.mkdir(parents=True, exist_ok=True)
                out_path.write_bytes(res.stdout)
                return {
                    "ok": True,
                    "displayId": did,
                    "screencapTarget": cand,
                    "mode": "adb_screencap",
                    "path": str(out_path),
                    "bytes": len(res.stdout),
                }
            last_err = (res.stderr or b"").decode("utf-8", errors="replace").strip()

        # Fallback for Android 11+ OVERLAY displays where `screencap -d` rejects non-HWC display IDs:
        # use Companion Bridge v0.6.0 `GET /v1/screenshot?display_id=<id>` (AccessibilityService.takeScreenshot).
        try:
            from bridge import CompanionBridge

            b = CompanionBridge()
            path, size = b.screenshot(out_path, display_id=did)
            return {
                "ok": True,
                "displayId": did,
                "mode": "companion_accessibility_takeScreenshot",
                "path": str(path),
                "width": size.width,
                "height": size.height,
                "bytes": path.stat().st_size,
            }
        except Exception as bridge_err:
            raise VirtualDisplayError(
                f"Failed capturing virtual display {did}: adb='{last_err}', companion='{bridge_err}'"
            ) from bridge_err

    def status(self) -> dict[str, Any]:
        devs = self.devices()
        connected = [d for d in devs if d["state"] == "device"]
        result: dict[str, Any] = {
            "ok": len(connected) > 0,
            "adbInstalled": True,
            "devices": devs,
            "savedTarget": self._saved_target(),
            "displays": [],
            "virtualDisplay": None,
        }
        if connected:
            displays = self.list_displays()
            result["displays"] = [d.to_dict() for d in displays]
            vd = self.find_virtual_display()
            result["virtualDisplay"] = vd.to_dict() if vd else None
        return result


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Autamedica Virtual Display (Wireless ADB) CLI")
    parser.add_argument("--serial", default=None, help="Explicit ADB device serial")
    sub = parser.add_subparsers(dest="cmd", required=True)

    sub.add_parser("status", help="Show ADB connection and active displays")

    p_pair = sub.add_parser("pair", help="Pair Wireless Debugging (host:port + 6-digit code)")
    p_pair.add_argument("host_port")
    p_pair.add_argument("code")

    p_conn = sub.add_parser("connect", help="Connect Wireless ADB (host:port)")
    p_conn.add_argument("host_port")

    p_create = sub.add_parser("create", help="Create isolated secondary VirtualDisplay")
    p_create.add_argument("--width", type=int, default=DEFAULT_WIDTH)
    p_create.add_argument("--height", type=int, default=DEFAULT_HEIGHT)
    p_create.add_argument("--density", type=int, default=DEFAULT_DENSITY)
    p_create.add_argument("--no-secure", action="store_true")
    p_create.add_argument("--no-own-content", action="store_true")

    sub.add_parser("destroy", help="Destroy secondary VirtualDisplay")

    p_launch = sub.add_parser("launch", help="Launch an Android package on the virtual display")
    p_launch.add_argument("package")
    p_launch.add_argument("--display-id", type=int, default=None)

    p_tap = sub.add_parser("tap", help="Tap (x, y) on the virtual display")
    p_tap.add_argument("x", type=int)
    p_tap.add_argument("y", type=int)
    p_tap.add_argument("--display-id", type=int, default=None)

    p_shot = sub.add_parser("screenshot", help="Capture PNG screenshot of virtual display")
    p_shot.add_argument("out_path")
    p_shot.add_argument("--display-id", type=int, default=None)

    args = parser.parse_args(argv)
    ctl = VirtualDisplayController(serial=args.serial)

    try:
        if args.cmd == "status":
            out = ctl.status()
        elif args.cmd == "pair":
            out = ctl.pair(args.host_port, args.code)
        elif args.cmd == "connect":
            out = ctl.connect(args.host_port)
        elif args.cmd == "create":
            out = ctl.create(
                width=args.width,
                height=args.height,
                density=args.density,
                secure=not args.no_secure,
                own_content_only=not args.no_own_content,
            )
        elif args.cmd == "destroy":
            out = ctl.destroy()
        elif args.cmd == "launch":
            out = ctl.launch_app(args.package, display_id=args.display_id)
        elif args.cmd == "tap":
            out = ctl.tap(args.x, args.y, display_id=args.display_id)
        elif args.cmd == "screenshot":
            out = ctl.screenshot(Path(args.out_path), display_id=args.display_id)
        else:
            raise VirtualDisplayError(f"Unknown command: {args.cmd}")
        print(json.dumps(out, indent=2, ensure_ascii=False))
        return 0 if out.get("ok", True) else 1
    except VirtualDisplayError as exc:
        print(json.dumps({"ok": False, "error": str(exc)}, indent=2, ensure_ascii=False))
        return 1


if __name__ == "__main__":
    sys.exit(main())
