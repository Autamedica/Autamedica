"""TinyFish-style 4-Tier Automation Router & Codified Learning Replay Engine.

Tiers (fastest / lowest-cost first):
  Tier 0: Direct HTTP semantic fetch (no browser, no screen focus needed)
  Tier 1: Companion WebView DOM (/v1/browser/snapshot, /fill, /click, /evaluate)
  Tier 2: Compact Android Accessibility Tree (/v1/ui/compact, /set_text, /click_text, /batch)
  Tier 3: Visual Screenshot + Tesseract OCR fallback (only if Tier 2 yields <3 elements)

Codified Learning (FlowStore):
  Saves verified multi-step workflows to ~/.local/share/autamedica-android/flows/<name>.json
  and replays them deterministically via /v1/batch with automatic semantic self-healing
  when a node path shifts between runs.
"""

from __future__ import annotations

import argparse
import html
import json
import re
import sys
import time
import urllib.error
import urllib.request
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from bridge import CompanionBridge, CompanionBridgeError

DEFAULT_FLOWS_DIR = Path("/root/.local/share/autamedica-android/flows")
_VAR_PATTERN = re.compile(r"\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}")


# ---------------------------------------------------------------------------
# Tier 0: Direct Semantic HTTP Fetch (TinyFetch equivalent)
# ---------------------------------------------------------------------------

_SCRIPT_STYLE_RE = re.compile(r"<(script|style|noscript|svg)[^>]*>.*?</\1>", re.I | re.S)
_TAG_RE = re.compile(r"<[^>]+>")
_WS_RE = re.compile(r"[ \t\r\f\v]+")
_NL_RE = re.compile(r"\n{3,}")
_TITLE_RE = re.compile(r"<title[^>]*>(.*?)</title>", re.I | re.S)
_LINK_RE = re.compile(r'<a[^>]+href=["\']([^"\']+)["\'][^>]*>(.*?)</a>', re.I | re.S)


def fetch_clean(url: str, timeout_s: float = 12.0, max_chars: int = 16000) -> dict[str, Any]:
    """Tier 0: Fetch a URL over HTTP and return clean semantic text/JSON + links."""
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36",
            "Accept": "application/json, text/html, text/plain;q=0.9, */*;q=0.5",
        },
    )
    t0 = time.monotonic()
    try:
        with urllib.request.urlopen(req, timeout=timeout_s) as resp:
            ctype = resp.headers.get("Content-Type", "")
            raw = resp.read(2 * 1024 * 1024).decode("utf-8", errors="replace")
            status = resp.status
            final_url = resp.geturl()
    except urllib.error.HTTPError as exc:
        return {
            "ok": False,
            "tier": 0,
            "status": exc.code,
            "url": url,
            "error": f"HTTP {exc.code}",
            "needs_browser": exc.code in (401, 403, 429),
        }
    except Exception as exc:
        return {"ok": False, "tier": 0, "url": url, "error": str(exc), "needs_browser": True}

    elapsed_ms = round((time.monotonic() - t0) * 1000.0, 1)
    if "application/json" in ctype.lower():
        try:
            return {
                "ok": True,
                "tier": 0,
                "status": status,
                "url": final_url,
                "elapsed_ms": elapsed_ms,
                "json": json.loads(raw),
            }
        except json.JSONDecodeError:
            pass

    title_m = _TITLE_RE.search(raw)
    title = html.unescape(_TAG_RE.sub("", title_m.group(1))).strip() if title_m else ""
    links: list[dict[str, str]] = []
    for href, inner in _LINK_RE.findall(raw)[:80]:
        label = html.unescape(_TAG_RE.sub("", inner)).strip()
        if href and not href.startswith(("javascript:", "#")) and label:
            links.append({"text": label[:100], "href": href})

    cleaned = _SCRIPT_STYLE_RE.sub("\n", raw)
    cleaned = re.sub(r"</?(p|div|li|tr|h[1-6]|br|section|article)[^>]*>", "\n", cleaned, flags=re.I)
    cleaned = html.unescape(_TAG_RE.sub(" ", cleaned))
    cleaned = "\n".join(_WS_RE.sub(" ", line).strip() for line in cleaned.splitlines())
    cleaned = _NL_RE.sub("\n\n", cleaned).strip()

    js_shell = len(cleaned) < 120 and ("__next" in raw.lower() or "id=\"root\"" in raw.lower() or "id=\"app\"" in raw.lower())
    return {
        "ok": True,
        "tier": 0,
        "status": status,
        "url": final_url,
        "title": title,
        "elapsed_ms": elapsed_ms,
        "text": cleaned[:max_chars],
        "links": links[:40],
        "needs_browser": js_shell,
    }


# ---------------------------------------------------------------------------
# Codified Learning: FlowStore (Save & Self-Healing Replay)
# ---------------------------------------------------------------------------

@dataclass
class FlowRecipe:
    name: str
    target: str  # package name (e.g. com.autamedica.android) or URL
    steps: list[dict[str, Any]]
    tier: int = 2
    description: str = ""
    defaults: dict[str, str] = field(default_factory=dict)
    read_only: bool = True
    success_count: int = 0
    last_run_ms: float = 0.0
    updated_at: str = field(default_factory=lambda: time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()))

    def to_dict(self) -> dict[str, Any]:
        return {
            "name": self.name,
            "target": self.target,
            "tier": self.tier,
            "description": self.description,
            "defaults": self.defaults,
            "read_only": self.read_only,
            "steps": self.steps,
            "success_count": self.success_count,
            "last_run_ms": self.last_run_ms,
            "updated_at": self.updated_at,
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "FlowRecipe":
        return cls(
            name=str(data["name"]),
            target=str(data.get("target", "")),
            steps=list(data.get("steps", [])),
            tier=int(data.get("tier", 2)),
            description=str(data.get("description", "")),
            defaults={str(k): str(v) for k, v in (data.get("defaults") or {}).items()},
            read_only=bool(data.get("read_only", True)),
            success_count=int(data.get("success_count", 0)),
            last_run_ms=float(data.get("last_run_ms", 0.0)),
            updated_at=str(data.get("updated_at", "")),
        )


def _substitute_vars(obj: Any, values: dict[str, str]) -> Any:
    if isinstance(obj, str):
        return _VAR_PATTERN.sub(lambda m: values.get(m.group(1), m.group(0)), obj)
    if isinstance(obj, list):
        return [_substitute_vars(v, values) for v in obj]
    if isinstance(obj, dict):
        return {k: _substitute_vars(v, values) for k, v in obj.items()}
    return obj


class FlowStore:
    """Persists codified automation recipes for deterministic zero-LLM replay."""

    def __init__(self, base_dir: Path = DEFAULT_FLOWS_DIR) -> None:
        self.base_dir = Path(base_dir)
        self.base_dir.mkdir(parents=True, exist_ok=True)

    def _path(self, name: str) -> Path:
        safe = re.sub(r"[^a-zA-Z0-9._-]+", "_", name).strip("_")
        if not safe:
            raise ValueError("Invalid flow name")
        return self.base_dir / f"{safe}.json"

    def save(self, recipe: FlowRecipe) -> Path:
        recipe.updated_at = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        p = self._path(recipe.name)
        p.write_text(json.dumps(recipe.to_dict(), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        return p

    def load(self, name: str) -> FlowRecipe | None:
        p = self._path(name)
        if not p.exists():
            return None
        return FlowRecipe.from_dict(json.loads(p.read_text(encoding="utf-8")))

    def delete(self, name: str) -> bool:
        p = self._path(name)
        if p.exists():
            p.unlink()
            return True
        return False

    def list_flows(self) -> list[dict[str, Any]]:
        out: list[dict[str, Any]] = []
        for p in sorted(self.base_dir.glob("*.json")):
            try:
                d = json.loads(p.read_text(encoding="utf-8"))
                out.append({
                    "name": d.get("name", p.stem),
                    "target": d.get("target", ""),
                    "tier": d.get("tier", 2),
                    "description": d.get("description", ""),
                    "defaults": d.get("defaults", {}),
                    "read_only": bool(d.get("read_only", True)),
                    "steps": len(d.get("steps", [])),
                    "success_count": d.get("success_count", 0),
                    "last_run_ms": d.get("last_run_ms", 0.0),
                })
            except Exception:
                continue
        return out


# ---------------------------------------------------------------------------
# 4-Tier SmartAgent Router
# ---------------------------------------------------------------------------

class SmartAgent:
    """Routes UI & web tasks across Tier 0 -> Tier 1 -> Tier 2 -> Tier 3 + Replay."""

    def __init__(
        self,
        bridge: CompanionBridge | None = None,
        flows: FlowStore | None = None,
    ) -> None:
        self.bridge = bridge or CompanionBridge()
        self.flows = flows or FlowStore()

    def perceive(self, prefer_web: bool = False, ocr_fallback_path: Path | None = None) -> dict[str, Any]:
        """Automatically select the fastest perception tier that returns useful elements."""
        t0 = time.monotonic()

        # Tier 1: Companion WebView DOM snapshot
        if prefer_web:
            try:
                h = self.bridge.health()
                if h.get("browserActivityReady"):
                    els = self.bridge.browser_snapshot()
                    if els:
                        return {
                            "tier": 1,
                            "source": "webview_dom",
                            "elapsed_ms": round((time.monotonic() - t0) * 1000.0, 1),
                            "elements": els,
                        }
            except CompanionBridgeError:
                pass

        # Tier 2: Compact Android Accessibility Tree (Transactional Snapshot v4)
        compact = self.bridge.ui_compact()
        elements = compact.get("elements") or []
        if compact.get("available") and len(elements) >= 3:
            return {
                "tier": 2,
                "source": "a11y_compact",
                "package": compact.get("package", ""),
                "snapshotId": compact.get("snapshotId", ""),
                "generation": compact.get("generation", 0),
                "elapsed_ms": round((time.monotonic() - t0) * 1000.0, 1),
                "elements": elements,
                "fallback_a11y": bool(compact.get("fallback")),
            }

        # Tier 3: Visual OCR fallback (only when A11y tree has <3 elements)
        out_png = ocr_fallback_path or Path("/tmp/smart_agent_fallback.png")
        self.bridge.screenshot(out_png)
        try:
            from ocr_analyzer import analyze_screenshot
            ocr = analyze_screenshot(out_png)
            return {
                "tier": 3,
                "source": "ocr_fallback",
                "package": compact.get("package", ""),
                "elapsed_ms": round((time.monotonic() - t0) * 1000.0, 1),
                "text": ocr.full_text,
                "word_count": len(ocr.words),
                "screenshot": str(out_png),
            }
        except Exception as exc:
            return {
                "tier": 3,
                "source": "screenshot_only",
                "package": compact.get("package", ""),
                "elapsed_ms": round((time.monotonic() - t0) * 1000.0, 1),
                "screenshot": str(out_png),
                "ocr_error": str(exc),
            }

    def fill_form_batch(
        self,
        assignments: list[tuple[str, str]],
        verify: bool = True,
        expected_package: str = "",
        snapshot_id: str = "",
    ) -> dict[str, Any]:
        """Fill multiple (path/ref, text) fields in a single guarded /v1/batch call."""
        t0 = time.monotonic()
        steps: list[dict[str, Any]] = []
        for target, txt in assignments:
            step: dict[str, Any] = {"action": "set_text", "text": txt, "stop_on_error": False}
            if target.startswith("e") and target[1:].isdigit():
                step["ref"] = target
            else:
                step["path"] = target
            steps.append(step)
        if verify:
            steps.append({"action": "ui_compact"})
        res = self.bridge.batch(steps, expected_package=expected_package, snapshot_id=snapshot_id)
        elapsed_ms = round((time.monotonic() - t0) * 1000.0, 1)
        return {"ok": bool(res.get("ok")), "elapsed_ms": elapsed_ms, "batch": res}

    def replay(
        self,
        name: str,
        overrides: dict[str, str] | None = None,
        return_to_termux: bool = False,
        require_unlocked: bool = True,
    ) -> dict[str, Any]:
        """Deterministically replay a saved FlowRecipe with semantic self-healing."""
        recipe = self.flows.load(name)
        if recipe is None:
            raise ValueError(f"Unknown flow recipe: {name}")

        if require_unlocked and not self.bridge.is_screen_ready():
            return {
                "ok": False,
                "name": name,
                "tier": recipe.tier,
                "reason": "screen_locked_or_off",
                "error": "Screen is off or locked; refusing blind replay",
            }

        t0 = time.monotonic()
        values = dict(recipe.defaults)
        if overrides:
            values.update({str(k): str(v) for k, v in overrides.items()})
        resolved_steps: list[dict[str, Any]] = [_substitute_vars(step, values) for step in recipe.steps]

        try:
            # Tier 1 DOM replay (Companion WebView HTTP Tier-1)
            if recipe.tier == 1:
                results = []
                all_ok = True
                for step in resolved_steps:
                    act = step.get("action")
                    if act == "navigate":
                        r = self.bridge.browser_navigate(step["url"])
                    elif act == "wait":
                        r = self.bridge.browser_wait(
                            selector=str(step.get("selector", "")),
                            text=str(step.get("text", "")),
                            timeout_ms=int(step.get("timeout_ms", 10000)),
                        )
                    elif act == "fill":
                        r = self.bridge.browser_fill(step["selector"], step["value"])
                    elif act == "click":
                        r = self.bridge.browser_click(step["selector"])
                    elif act == "state":
                        r = self.bridge.browser_state()
                    elif act == "snapshot":
                        els = self.bridge.browser_snapshot()
                        r = {"ok": True, "elementCount": len(els), "elements": els[:40]}
                    elif act == "evaluate":
                        r = {"ok": True, "value": self.bridge.browser_evaluate(step["script"])}
                    elif act == "sleep":
                        time.sleep(float(step.get("ms", 300)) / 1000.0)
                        r = {"ok": True}
                    else:
                        raise ValueError(f"Unknown Tier-1 flow action: {act}")
                    results.append({"action": act, "result": r})
                    if isinstance(r, dict) and r.get("ok") is False and step.get("stop_on_error", True):
                        all_ok = False
                        break
                elapsed_ms = round((time.monotonic() - t0) * 1000.0, 1)
                if all_ok:
                    recipe.success_count += 1
                    recipe.last_run_ms = elapsed_ms
                    self.flows.save(recipe)
                return {"ok": all_ok, "name": name, "tier": 1, "elapsed_ms": elapsed_ms, "results": results}

            # Tier 2 A11y batch replay with semantic self-healing fallback
            try:
                res = self.bridge.batch(resolved_steps)
                if res.get("ok"):
                    elapsed_ms = round((time.monotonic() - t0) * 1000.0, 1)
                    recipe.success_count += 1
                    recipe.last_run_ms = elapsed_ms
                    self.flows.save(recipe)
                    return {"ok": True, "name": name, "tier": 2, "healed": False, "elapsed_ms": elapsed_ms, "results": res}
            except CompanionBridgeError:
                pass

            # Self-healing pass: re-resolve broken paths by anchor text / hint / viewId
            healed_results: list[dict[str, Any]] = []
            healed = False
            failed_error: str | None = None
            for idx, step in enumerate(resolved_steps):
                act = step.get("action")
                anchor = step.get("anchor_text") or step.get("text")
                if act in ("click", "set_text") and anchor:
                    compact = self.bridge.ui_compact()
                    els = compact.get("elements") or []
                    needle = str(anchor).lower()
                    match = next(
                        (
                            e for e in els
                            if needle in f"{e.get('text','')} {e.get('description','')} {e.get('hint','')}".lower()
                            and (act != "set_text" or e.get("editable"))
                        ),
                        None,
                    )
                    if match and match.get("path"):
                        step["path"] = match["path"]
                        # Update stored template path without overwriting {{var}} placeholders
                        if idx < len(recipe.steps):
                            recipe.steps[idx]["path"] = match["path"]
                        healed = True
                try:
                    step_res = self.bridge.batch([step])
                    healed_results.append(step_res)
                    if not step_res.get("ok") and step.get("stop_on_error", True):
                        failed_error = str(step_res.get("reason") or "step_failed")
                        break
                except CompanionBridgeError as err:
                    healed_results.append({"ok": False, "action": act, "error": str(err)})
                    if step.get("stop_on_error", True):
                        failed_error = str(err)
                        break

            elapsed_ms = round((time.monotonic() - t0) * 1000.0, 1)
            all_ok = failed_error is None and all(r.get("ok") for r in healed_results)
            if all_ok:
                recipe.success_count += 1
                recipe.last_run_ms = elapsed_ms
                self.flows.save(recipe)
            out: dict[str, Any] = {
                "ok": all_ok,
                "name": name,
                "tier": 2,
                "healed": healed,
                "elapsed_ms": elapsed_ms,
                "results": healed_results,
            }
            if failed_error:
                out["error"] = failed_error
            return out
        finally:
            if return_to_termux:
                try:
                    self.bridge.return_to_termux()
                except Exception:
                    pass


def seed_default_flows(store: FlowStore | None = None, overwrite: bool = False) -> list[str]:
    """Install production-ready, non-destructive starter recipes into FlowStore."""
    fs = store or FlowStore()
    recipes = [
        FlowRecipe(
            name="autamedica_open_and_audit",
            target="com.autamedica.android",
            tier=2,
            read_only=True,
            description="Abre Autamedica Android, verifica paquete activo y extrae snapshot compacto transaccional.",
            steps=[
                {"action": "open", "package": "com.autamedica.android", "update_expected_package": True},
                {"action": "assert_package", "package": "com.autamedica.android", "timeout_ms": 6000},
                {"action": "sleep", "ms": 800},
                {"action": "ui_compact"},
            ],
        ),
        FlowRecipe(
            name="autamedica_switch_login_role",
            target="com.autamedica.android",
            tier=2,
            read_only=True,
            description="Abre Autamedica Android y cambia la pestaña de rol en Login (Paciente/Médico/Farmácia/Empresa).",
            defaults={"role": "Médico"},
            steps=[
                {"action": "open", "package": "com.autamedica.android", "update_expected_package": True},
                {"action": "assert_package", "package": "com.autamedica.android", "timeout_ms": 6000},
                {"action": "wait_for_text", "text": "{{role}}", "expected_package": "com.autamedica.android", "timeout_ms": 5000},
                {"action": "click_text", "text": "{{role}}", "expected_package": "com.autamedica.android", "timeout_ms": 3000},
                {"action": "sleep", "ms": 400},
                {"action": "ui_compact"},
            ],
        ),
        FlowRecipe(
            name="autamedica_web_farmacia_smoke",
            target="https://www.autamedica.com/farmacia/solicitar",
            tier=1,
            read_only=True,
            description="Smoke test Tier-1 WebView del flujo Guardia en Farmacia (carga DOM, estado y snapshot interactivo).",
            defaults={"url": "https://www.autamedica.com/farmacia/solicitar"},
            steps=[
                {"action": "navigate", "url": "{{url}}"},
                {"action": "sleep", "ms": 800},
                {"action": "wait", "selector": "button, input, a", "timeout_ms": 12000},
                {"action": "state"},
                {"action": "snapshot"},
            ],
        ),
        FlowRecipe(
            name="autamedica_web_doctor_portal_smoke",
            target="https://doctor.autamedica.com",
            tier=1,
            read_only=True,
            description="Smoke test Tier-1 WebView del Portal Médico (carga DOM, estado y controles visibles).",
            defaults={"url": "https://doctor.autamedica.com"},
            steps=[
                {"action": "navigate", "url": "{{url}}"},
                {"action": "sleep", "ms": 800},
                {"action": "wait", "selector": "button, input, a", "timeout_ms": 12000},
                {"action": "state"},
                {"action": "snapshot"},
            ],
        ),
        FlowRecipe(
            name="gmail_search_inbox",
            target="com.google.android.gm",
            tier=2,
            read_only=True,
            description="Abre Gmail, busca correos por término (ej. Play Store / Farmalink / Supabase) y devuelve snapshot.",
            defaults={"query": "Play Store"},
            steps=[
                {"action": "open", "package": "com.google.android.gm", "update_expected_package": True},
                {"action": "assert_package", "package": "com.google.android.gm", "timeout_ms": 6000},
                {"action": "click_text", "text": "Pesquisar", "expected_package": "com.google.android.gm", "timeout_ms": 3000, "stop_on_error": False},
                {"action": "click_text", "text": "Buscar", "expected_package": "com.google.android.gm", "timeout_ms": 2000, "stop_on_error": False},
                {"action": "type", "text": "{{query}}", "expected_package": "com.google.android.gm"},
                {"action": "ime_action", "expected_package": "com.google.android.gm"},
                {"action": "sleep", "ms": 1200},
                {"action": "ui_compact"},
            ],
        ),
        FlowRecipe(
            name="whatsapp_search_chat_readonly",
            target="com.whatsapp",
            tier=2,
            read_only=True,
            description="Abre WhatsApp y filtra chats por nombre de contacto en modo solo lectura (nunca envía mensajes).",
            defaults={"contact": "Autamedica"},
            steps=[
                {"action": "open", "package": "com.whatsapp", "update_expected_package": True},
                {"action": "assert_package", "package": "com.whatsapp", "timeout_ms": 6000},
                {"action": "click_text", "text": "Pesquisar", "expected_package": "com.whatsapp", "timeout_ms": 3000, "stop_on_error": False},
                {"action": "click_text", "text": "Buscar", "expected_package": "com.whatsapp", "timeout_ms": 2000, "stop_on_error": False},
                {"action": "type", "text": "{{contact}}", "expected_package": "com.whatsapp"},
                {"action": "sleep", "ms": 800},
                {"action": "ui_compact"},
            ],
        ),
        FlowRecipe(
            name="linkedin_search_readonly",
            target="com.linkedin.android",
            tier=2,
            read_only=True,
            description="Abre LinkedIn y busca perfiles/empresas en modo solo lectura (nunca envía invitaciones).",
            defaults={"query": "diretor medico"},
            steps=[
                {"action": "open", "package": "com.linkedin.android", "update_expected_package": True},
                {"action": "assert_package", "package": "com.linkedin.android", "timeout_ms": 6000},
                {"action": "click_text", "text": "Pesquisar", "expected_package": "com.linkedin.android", "timeout_ms": 3500, "stop_on_error": False},
                {"action": "click_text", "text": "Buscar", "expected_package": "com.linkedin.android", "timeout_ms": 2000, "stop_on_error": False},
                {"action": "type", "text": "{{query}}", "expected_package": "com.linkedin.android"},
                {"action": "ime_action", "expected_package": "com.linkedin.android"},
                {"action": "sleep", "ms": 1500},
                {"action": "ui_compact"},
            ],
        ),
        FlowRecipe(
            name="chatgpt_prepare_draft",
            target="com.openai.chatgpt",
            tier=2,
            read_only=True,
            description="Abre ChatGPT y escribe un borrador de prompt semánticamente (sin coordenadas fijas y sin enviarlo).",
            defaults={"prompt": "Hola, confirmá estado de herramientas conectadas."},
            steps=[
                {"action": "open", "package": "com.openai.chatgpt", "update_expected_package": True},
                {"action": "assert_package", "package": "com.openai.chatgpt", "timeout_ms": 6000},
                {"action": "wait_idle", "quiet_ms": 300, "timeout_ms": 4000, "stop_on_error": False},
                {"action": "click_any_text", "texts": ["Message", "Mensaje", "Mensagem", "Ask anything", "Pergunte"], "expected_package": "com.openai.chatgpt", "timeout_ms": 3500, "stop_on_error": False},
                {"action": "paste", "text": "{{prompt}}", "expected_package": "com.openai.chatgpt"},
                {"action": "wait_idle", "quiet_ms": 250, "timeout_ms": 2000, "stop_on_error": False},
            ],
        ),
    ]
    saved: list[str] = []
    for r in recipes:
        if overwrite or fs.load(r.name) is None:
            fs.save(r)
            saved.append(r.name)
    return saved


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Autamedica SmartAgent & FlowStore CLI")
    sub = parser.add_subparsers(dest="cmd", required=True)

    sub.add_parser("list", help="List saved FlowStore recipes")

    p_seed = sub.add_parser("seed", help="Seed default production recipes into FlowStore")
    p_seed.add_argument("--overwrite", action="store_true")

    p_show = sub.add_parser("show", help="Show full JSON of a saved recipe")
    p_show.add_argument("name")

    p_save = sub.add_parser("save", help="Save a recipe from JSON string")
    p_save.add_argument("recipe_json")

    p_del = sub.add_parser("delete", help="Delete a saved recipe")
    p_del.add_argument("name")

    p_rep = sub.add_parser("replay", help="Replay a saved recipe with optional --var key=val overrides")
    p_rep.add_argument("name")
    p_rep.add_argument("--var", action="append", default=[], help="Override variable (key=value)")
    p_rep.add_argument("--return-to-termux", action="store_true")

    args = parser.parse_args(argv)
    store = FlowStore()

    if args.cmd == "list":
        print(json.dumps({"ok": True, "flows": store.list_flows()}, indent=2, ensure_ascii=False))
        return 0
    if args.cmd == "seed":
        saved = seed_default_flows(store, overwrite=args.overwrite)
        print(json.dumps({"ok": True, "seeded": saved, "total": len(store.list_flows())}, indent=2, ensure_ascii=False))
        return 0
    if args.cmd == "show":
        rec = store.load(args.name)
        if rec is None:
            print(json.dumps({"ok": False, "error": f"Unknown flow: {args.name}"}))
            return 1
        print(json.dumps({"ok": True, "flow": rec.to_dict()}, indent=2, ensure_ascii=False))
        return 0
    if args.cmd == "save":
        data = json.loads(args.recipe_json)
        rec = FlowRecipe.from_dict(data)
        p = store.save(rec)
        print(json.dumps({"ok": True, "saved": rec.name, "path": str(p)}, indent=2, ensure_ascii=False))
        return 0
    if args.cmd == "delete":
        ok = store.delete(args.name)
        print(json.dumps({"ok": ok, "deleted": args.name}))
        return 0 if ok else 1
    if args.cmd == "replay":
        overrides: dict[str, str] = {}
        for kv in args.var:
            if "=" in kv:
                k, v = kv.split("=", 1)
                overrides[k.strip()] = v
        agent = SmartAgent(flows=store)
        res = agent.replay(args.name, overrides=overrides, return_to_termux=args.return_to_termux)
        print(json.dumps(res, indent=2, ensure_ascii=False))
        return 0 if res.get("ok") else 1
    return 1


if __name__ == "__main__":
    sys.exit(main())
