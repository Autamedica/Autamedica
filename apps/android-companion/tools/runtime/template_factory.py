"""Runtime Template Factory client helper for Autamedica Companion (#1098).

Wraps the authenticated Control Bridge endpoints for:
- PII-redacted Study Mode capture and multi-screen sessions
- Runtime template CRUD (list, get, create, update, delete, export, import)
- Generic template batch execution with denominator & timing reports
"""

from __future__ import annotations

import json
import urllib.parse
from pathlib import Path
from typing import Any

from bridge import CompanionBridge, CompanionBridgeError

TEMPLATES_DIR = Path(__file__).resolve().parents[2] / "templates"
DEFAULT_WHATSAPP_DELETE_TEMPLATE = TEMPLATES_DIR / "whatsapp_delete_groups.v1.json"
REQUIRED_EXCLUSIONS = ("Guardia", "Cátedra", "Clases Gratuitas")


def load_template_file(path: Path) -> dict[str, Any]:
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ValueError("Template JSON must be an object")
    return data


def _json_request(bridge: CompanionBridge, method: str, path: str, payload: dict[str, Any] | None = None) -> dict[str, Any]:
    body = json.dumps(payload).encode("utf-8") if payload is not None else None
    content_type = "application/json" if body is not None else None
    status, _, raw_bytes = bridge._request_raw(method, path, body=body, content_type=content_type)
    raw = raw_bytes.decode("utf-8", errors="replace")
    if status >= 400:
        raise CompanionBridgeError(f"{method} {path} failed with HTTP {status}: {raw}")
    return json.loads(raw) if raw else {"ok": True}


class TemplateFactoryClient:
    """High-level client for auditing apps and running runtime Companion templates."""

    def __init__(self, bridge: CompanionBridge) -> None:
        self.bridge = bridge

    def study_capture(self, display_id: int = 0, window_id: int = -1) -> dict[str, Any]:
        return self.bridge.get(f"/v1/study/capture?display_id={display_id}&window_id={window_id}")

    def study_session_start(self, name: str, target_package: str = "") -> dict[str, Any]:
        return self.bridge.post("/v1/study/session/start", {"name": name, "target_package": target_package})

    def study_session_snapshot(self, note: str = "", display_id: int = 0, window_id: int = -1) -> dict[str, Any]:
        return self.bridge.post(
            "/v1/study/session/snapshot",
            {"note": note, "display_id": display_id, "window_id": window_id},
        )

    def study_session_current(self) -> dict[str, Any]:
        return self.bridge.get("/v1/study/session/current")

    def study_session_stop(self) -> dict[str, Any]:
        return self.bridge.post("/v1/study/session/stop", {})

    def list_templates(self) -> dict[str, Any]:
        return self.bridge.get("/v1/templates")

    def get_template(self, template_id: str) -> dict[str, Any]:
        return self.bridge.get(f"/v1/templates/{urllib.parse.quote(template_id, safe='')}")

    def create_template(self, definition: dict[str, Any], *, overwrite: bool = False) -> dict[str, Any]:
        payload = {"definition": definition, "overwrite": overwrite}
        return _json_request(self.bridge, "POST", "/v1/templates", payload)

    def update_template(self, template_id: str, definition: dict[str, Any]) -> dict[str, Any]:
        encoded = urllib.parse.quote(template_id, safe="")
        return _json_request(self.bridge, "PUT", f"/v1/templates/{encoded}", {"definition": definition})

    def delete_template(self, template_id: str) -> dict[str, Any]:
        encoded = urllib.parse.quote(template_id, safe="")
        return _json_request(self.bridge, "DELETE", f"/v1/templates/{encoded}")

    def export_templates(self, template_id: str | None = None) -> dict[str, Any]:
        if template_id:
            return self.bridge.get(f"/v1/templates/export?id={urllib.parse.quote(template_id, safe='')}")
        return self.bridge.get("/v1/templates/export")

    def import_templates(self, templates: list[dict[str, Any]], *, overwrite: bool = False) -> dict[str, Any]:
        return _json_request(
            self.bridge, "POST", "/v1/templates/import", {"templates": templates, "overwrite": overwrite}
        )

    def run_template(
        self,
        template_id: str,
        *,
        batch_size: int | None = None,
        exclusions: list[str] | None = None,
        variables: dict[str, str] | None = None,
        authorized_irreversible: bool = False,
        dry_run: bool = False,
        sync: bool = True,
        display_id: int = 0,
        window_id: int = -1,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "authorized_irreversible": authorized_irreversible,
            "dry_run": dry_run,
            "sync": sync,
            "display_id": display_id,
            "window_id": window_id,
        }
        if batch_size is not None:
            payload["batch_size"] = batch_size
        if exclusions is not None:
            payload["exclusions"] = exclusions
        if variables is not None:
            payload["variables"] = variables
        encoded = urllib.parse.quote(template_id, safe="")
        return _json_request(self.bridge, "POST", f"/v1/templates/{encoded}/run", payload)

    def stop_run(self, source: str = "template_factory_cli") -> dict[str, Any]:
        return self.bridge.post("/v1/runs/stop", {"source": source})

    def run_chain(
        self,
        chain_id: str,
        phases: list[dict[str, Any]],
        *,
        version: str = "1.0.0",
        variables: dict[str, str] | None = None,
        authorized_phases: list[str] | None = None,
        authorized_irreversible: bool = False,
        dry_run: bool = False,
        sync: bool = True,
        display_id: int = 0,
        window_id: int = -1,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "chain_id": chain_id,
            "version": version,
            "phases": phases,
            "authorized_irreversible": authorized_irreversible,
            "dry_run": dry_run,
            "sync": sync,
            "display_id": display_id,
            "window_id": window_id,
        }
        if variables is not None:
            payload["variables"] = variables
        if authorized_phases is not None:
            payload["authorized_phases"] = authorized_phases
        return _json_request(self.bridge, "POST", "/v1/chains/run", payload)

    def resume_chain(
        self,
        chain_run_id: str,
        *,
        authorized_phases: list[str] | None = None,
        variables: dict[str, str] | None = None,
        sync: bool = True,
        display_id: int = 0,
        window_id: int = -1,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "chain_run_id": chain_run_id,
            "sync": sync,
            "display_id": display_id,
            "window_id": window_id,
        }
        if authorized_phases is not None:
            payload["authorized_phases"] = authorized_phases
        if variables is not None:
            payload["variables"] = variables
        return _json_request(self.bridge, "POST", "/v1/chains/resume", payload)

    def chain_status(self) -> dict[str, Any]:
        return self.bridge.get("/v1/chains/status")
